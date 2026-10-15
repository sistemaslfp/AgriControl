import { Injectable, inject } from '@angular/core';

import { ApiService } from '../api/api.service';
import { CatalogQueryService } from '../catalog/catalog-query.service';
import { DatabaseService } from '../db/database.service';
import { SyncQueueService } from '../sync/sync-queue.service';
import { RegistroMeta, RespaldoEdicion } from '../sync/sync.models';
import { AsignacionesService } from './asignaciones.service';

/**
 * Edicion de tareas AM abiertas capturadas en ESTE equipo (v0.1.60).
 *
 * El guid de un AM nunca cambia. Segun donde este cada persona:
 *   PENDIENTE  se reescribe su payload en la cola; no viaja nada nuevo.
 *   ENVIANDO   no se toca: se pide reintentar en unos segundos.
 *   ENVIADO    se encola un `am_edicion` que apunta al AM por `am_guid`.
 *
 * Quitar a alguien ya enviado lo ANULA en el servidor (queda libre para otra
 * tarea sin cerrarla en 0). Agregar a alguien es un AM nuevo con el mismo
 * `captura_guid`. Cambiar una persona por otra son las dos cosas.
 */

export type EstadoPersona = 'PENDIENTE' | 'ENVIANDO' | 'ENVIADO';

export interface PersonaAbierta {
  amGuid: string;
  personalId: number;
  nombre: string;
  estado: EstadoPersona;
}

export interface TareaAbierta {
  clave: string;
  fecha: string;
  capturaGuid: string | null;
  /** Encabezado del AM original: no se edita. */
  fechaProceso: string;
  fincaId: number;
  responsableId: number;
  justificacionRetro: string | null;
  cultivoId: number;
  loteId: number;
  subtareaId: number;
  moduloIds: number[];
  comentario: string;
  personas: PersonaAbierta[];
  // Resuelto contra catalogos, para la tarjeta.
  lote: string;
  modulos: string;
  subtarea: string;
  tarea: string;
}

export interface CambiosTarea {
  cultivoId: number;
  loteId: number;
  subtareaId: number;
  moduloIds: number[];
  /** Ids de las personas que quedan en la tarea (las de antes y las nuevas). */
  personalIds: number[];
  /** Se agrega al comentario anterior; vacio = sin comentario nuevo. */
  comentarioNuevo: string;
}

interface FilaAm {
  guid: string;
  personal_id: number;
  fecha: string;
  lote_id: number;
  subtarea_id: number;
  modulos: string | null;
  captura_guid: string | null;
  created_at: string;
  estado: EstadoPersona;
  payload: string;
  meta: string | null;
}

@Injectable({ providedIn: 'root' })
export class EdicionAmService {
  private readonly database = inject(DatabaseService);
  private readonly catalogo = inject(CatalogQueryService);
  private readonly cola = inject(SyncQueueService);
  private readonly asignaciones = inject(AsignacionesService);
  private readonly api = inject(ApiService);

  /**
   * Tareas AM abiertas de esa fecha, cargadas en este equipo, una por tarea.
   *
   * `conServidor`: se descartan las ENVIADAS que el servidor ya no lista como
   * abiertas (las cerro otro equipo). Sin red se muestran todas y
   * `verificado` vuelve en false.
   */
  async listar(
    fecha: string,
    conServidor = true,
  ): Promise<{ tareas: TareaAbierta[]; verificado: boolean }> {
    const filas = await this.filasAbiertas(fecha);

    let verificado = false;
    let abiertasServidor: Set<string> | null = null;
    if (!conServidor) {
      verificado = false;
    } else if (filas.some((f) => f.estado === 'ENVIADO')) {
      try {
        const r = await this.api.amAbiertos(fecha, null, 'todos');
        abiertasServidor = new Set(r.asignaciones.map((a) => a.am_guid));
        verificado = true;
      } catch {
        abiertasServidor = null;
      }
    } else {
      verificado = true;
    }

    const vivas = filas.filter(
      (f) => f.estado !== 'ENVIADO' || abiertasServidor === null || abiertasServidor.has(f.guid),
    );

    const grupos = new Map<string, FilaAm[]>();
    for (const f of vivas) {
      const p = this.payload(f);
      const m = this.meta(f);
      const cultivo = m?.cultivoId ?? Number(p['cultivo_id'] ?? 0);
      const clave = [
        f.captura_guid ?? f.guid,
        cultivo,
        f.lote_id,
        f.subtarea_id,
        f.modulos ?? '',
      ].join('|');
      const g = grupos.get(clave);
      if (g) {
        g.push(f);
      } else {
        grupos.set(clave, [f]);
      }
    }

    const nombres = await this.catalogo.nombresPersonal(vivas.map((f) => f.personal_id));
    const tareas: TareaAbierta[] = [];
    for (const [clave, g] of grupos) {
      const f0 = g[0];
      const p = this.payload(f0);
      const m = this.meta(f0);
      const moduloIds = String(f0.modulos ?? '')
        .split(',')
        .map(Number)
        .filter((x) => x > 0);
      const lote = await this.catalogo.lote(f0.lote_id);
      const sub = await this.catalogo.subtarea(f0.subtarea_id);
      const nombresMod = await this.catalogo.nombresModulo(moduloIds);
      tareas.push({
        clave,
        fecha,
        capturaGuid: f0.captura_guid,
        fechaProceso: String(p['fecha_proceso'] ?? ''),
        fincaId: Number(p['finca_id'] ?? 0),
        responsableId: Number(p['responsable_id'] ?? 0),
        justificacionRetro: (p['justificacion_retro'] as string | null) ?? null,
        cultivoId: m?.cultivoId ?? Number(p['cultivo_id'] ?? 0),
        loteId: f0.lote_id,
        subtareaId: f0.subtarea_id,
        moduloIds,
        comentario: m?.comentario ?? String(p['comentario'] ?? ''),
        personas: g.map((f) => ({
          amGuid: f.guid,
          personalId: f.personal_id,
          nombre: nombres.get(f.personal_id) ?? `Trabajador ${f.personal_id}`,
          estado: f.estado,
        })),
        lote: lote?.nombre ?? `Lote ${f0.lote_id}`,
        modulos: moduloIds.map((x) => nombresMod.get(x) ?? String(x)).join(', '),
        subtarea: sub?.nombre ?? `Subtarea ${f0.subtarea_id}`,
        tarea: sub?.tareaNombre ?? '',
      });
    }
    tareas.sort((a, b) => a.fechaProceso.localeCompare(b.fechaProceso) || a.lote.localeCompare(b.lote));
    return { tareas, verificado };
  }

  /**
   * Aplica los cambios de una tarea. Valida todo ANTES de tocar nada: una
   * persona ENVIANDO o una persona nueva con otro AM abierto cortan sin
   * dejar la tarea a medias.
   */
  async guardar(
    t: TareaAbierta,
    c: CambiosTarea,
  ): Promise<{ ok: true; resumen: string } | { error: string }> {
    // Releer el estado: entre que se abrio la tarea y se guarda, la cola pudo
    // haber mandado algo.
    const actuales = new Map(
      (await this.filasAbiertas(t.fecha)).map((f) => [f.guid, f] as const),
    );
    const personas = t.personas.map((p) => ({
      ...p,
      fila: actuales.get(p.amGuid) ?? null,
    }));
    if (personas.some((p) => p.fila?.estado === 'ENVIANDO')) {
      return { error: 'Parte de esta tarea se está enviando: espera unos segundos y vuelve a intentar.' };
    }
    if (personas.some((p) => !p.fila)) {
      return { error: 'Esta tarea cambió mientras la editabas (se cerró o se descartó). Vuelve a la lista.' };
    }

    const quedan = new Set(c.personalIds);
    const antes = new Set(t.personas.map((p) => p.personalId));
    const quitadas = personas.filter((p) => !quedan.has(p.personalId));
    const siguen = personas.filter((p) => quedan.has(p.personalId));
    const nuevas = c.personalIds.filter((id) => !antes.has(id));

    if (nuevas.length > 0) {
      const abiertos = await this.asignaciones.personasConAmAbierto(nuevas, t.fecha);
      if (abiertos.size > 0) {
        const nombres = await this.catalogo.nombresPersonal([...abiertos.keys()]);
        const lista = [...abiertos.keys()].map((id) => nombres.get(id) ?? `#${id}`).join(', ');
        return {
          error: `${lista} ya tiene(n) una tarea AM de ese día sin cerrar. Quítala(s) de esa tarea primero.`,
        };
      }
    }

    const comentarioNuevo = c.comentarioNuevo.trim();
    const comentarioTotal = comentarioNuevo
      ? (t.comentario.trim() ? `${t.comentario.trim()} | ${comentarioNuevo}` : comentarioNuevo).slice(0, 255)
      : t.comentario;
    const cambiaTarea =
      c.cultivoId !== t.cultivoId ||
      c.loteId !== t.loteId ||
      c.subtareaId !== t.subtareaId ||
      [...c.moduloIds].sort((a, b) => a - b).join(',') !==
        [...t.moduloIds].sort((a, b) => a - b).join(',');

    const edicion = crypto.randomUUID();
    const metaNueva = await this.metaVigente(c, comentarioTotal);
    let anuladas = 0;
    let modificadas = 0;

    // 1. Quitar
    for (const p of quitadas) {
      const f = p.fila!;
      if (f.estado === 'PENDIENTE') {
        const r = await this.cola.descartarPendiente(f.guid);
        if ('error' in r) {
          return { error: r.error };
        }
      } else {
        await this.cola.enqueue(
          'am_edicion',
          {
            am_guid: f.guid,
            trabajador_id: f.personal_id,
            accion: 'anular',
            comentario: comentarioNuevo,
          },
          {
            ...this.metaDeFila(f, metaNueva),
            trabajador: p.nombre,
            accion: 'anular',
            edicion,
            respaldo: this.respaldo(f),
          },
        );
        await this.borrarEspejo(f.guid);
      }
      anuladas++;
    }

    // 2. Modificar a los que siguen
    if (cambiaTarea || comentarioNuevo) {
      for (const p of siguen) {
        const f = p.fila!;
        if (f.estado === 'PENDIENTE') {
          const payload = {
            ...this.payload(f),
            cultivo_id: c.cultivoId,
            lote_id: c.loteId,
            subtarea_id: c.subtareaId,
            modulo_ids: c.moduloIds,
            comentario: comentarioTotal,
          };
          const r = await this.cola.reescribirPendiente(f.guid, payload);
          if ('error' in r) {
            return { error: r.error };
          }
        } else {
          await this.cola.enqueue(
            'am_edicion',
            {
              am_guid: f.guid,
              trabajador_id: f.personal_id,
              accion: 'modificar',
              cultivo_id: c.cultivoId,
              lote_id: c.loteId,
              subtarea_id: c.subtareaId,
              modulo_ids: c.moduloIds,
              comentario: comentarioNuevo,
            },
            { ...metaNueva, trabajador: p.nombre, accion: 'modificar', edicion, respaldo: this.respaldo(f) },
          );
          await this.cola.actualizarMeta(f.guid, metaNueva);
        }
        await this.actualizarEspejo(f.guid, c);
        modificadas++;
      }
    }

    // 3. Agregar: AM nuevos con el mismo encabezado y la misma captura.
    const captura = t.capturaGuid ?? crypto.randomUUID();
    for (const id of nuevas) {
      const guid = await this.cola.enqueue('am', {
        captura_guid: captura,
        fecha_proceso: t.fechaProceso,
        finca_id: t.fincaId,
        responsable_id: t.responsableId,
        cultivo_id: c.cultivoId,
        lote_id: c.loteId,
        subtarea_id: c.subtareaId,
        modulo_ids: c.moduloIds,
        personal_id: id,
        comentario: comentarioTotal,
        justificacion_retro: t.justificacionRetro,
      });
      await this.database.exclusivo(() =>
        this.asignaciones.registrarAm(guid, t.fecha, c.loteId, c.subtareaId, id, c.moduloIds, captura),
      );
    }

    const partes: string[] = [];
    if (modificadas > 0) partes.push(`${modificadas} modificada(s)`);
    if (anuladas > 0) partes.push(`${anuladas} quitada(s)`);
    if (nuevas.length > 0) partes.push(`${nuevas.length} agregada(s)`);
    return {
      ok: true,
      resumen: partes.length > 0 ? `Tarea actualizada: ${partes.join(', ')}.` : 'No había cambios que guardar.',
    };
  }

  // ------------------------------------------------------------------

  private async filasAbiertas(fecha: string): Promise<FilaAm[]> {
    const db = await this.database.abrir();
    const r = await db.query(
      `SELECT a.guid, a.personal_id, a.fecha, a.lote_id, a.subtarea_id, a.modulos,
              a.captura_guid, a.created_at, q.estado, q.payload, q.meta
         FROM am_persona_local a
         JOIN sync_queue q ON q.guid = a.guid AND q.tipo = 'am'
        WHERE a.fecha = ?
          AND q.estado IN ('PENDIENTE', 'ENVIANDO', 'ENVIADO')
          AND NOT EXISTS (
            SELECT 1 FROM pm_cierre_local p
             WHERE p.trabajador_id = a.personal_id
               AND p.fecha         = a.fecha
               AND p.lote_id       = a.lote_id
               AND p.subtarea_id   = a.subtarea_id
          )
        ORDER BY a.created_at;`,
      [fecha],
    );
    return ((r.values ?? []) as Record<string, unknown>[]).map((f) => ({
      guid: String(f['guid']),
      personal_id: Number(f['personal_id']),
      fecha: String(f['fecha']),
      lote_id: Number(f['lote_id']),
      subtarea_id: Number(f['subtarea_id']),
      modulos: f['modulos'] == null ? null : String(f['modulos']),
      captura_guid: f['captura_guid'] == null ? null : String(f['captura_guid']),
      created_at: String(f['created_at']),
      estado: String(f['estado']) as EstadoPersona,
      payload: String(f['payload']),
      meta: f['meta'] == null ? null : String(f['meta']),
    }));
  }

  private payload(f: FilaAm): Record<string, unknown> {
    try {
      return JSON.parse(f.payload) as Record<string, unknown>;
    } catch {
      return {};
    }
  }

  private meta(f: FilaAm): RegistroMeta | null {
    if (!f.meta) return null;
    try {
      return JSON.parse(f.meta) as RegistroMeta;
    } catch {
      return null;
    }
  }

  /** Lo que la tarjeta del AM tiene que mostrar despues de editarlo. */
  private async metaVigente(c: CambiosTarea, comentario: string): Promise<RegistroMeta> {
    const lote = await this.catalogo.lote(c.loteId);
    const sub = await this.catalogo.subtarea(c.subtareaId);
    const mods = await this.catalogo.nombresModulo(c.moduloIds);
    return {
      loteId: c.loteId,
      lote: lote?.nombre ?? `Lote ${c.loteId}`,
      subtareaId: c.subtareaId,
      subtarea: sub?.nombre ?? `Subtarea ${c.subtareaId}`,
      modulos: c.moduloIds.map((x) => mods.get(x) ?? String(x)).join(', '),
      cultivoId: c.cultivoId,
      moduloIds: c.moduloIds,
      comentario,
    };
  }

  /** La tarjeta de una anulacion habla de la tarea como estaba. */
  private metaDeFila(f: FilaAm, vigente: RegistroMeta): RegistroMeta {
    return {
      ...vigente,
      loteId: f.lote_id,
      subtareaId: f.subtarea_id,
      lote: undefined,
      subtarea: undefined,
      modulos: undefined,
    };
  }

  private respaldo(f: FilaAm): RespaldoEdicion {
    return {
      amGuid: f.guid,
      personalId: f.personal_id,
      fecha: f.fecha,
      loteId: f.lote_id,
      subtareaId: f.subtarea_id,
      modulos: f.modulos ?? '',
      capturaGuid: f.captura_guid,
      createdAt: f.created_at,
      metaAm: f.meta,
    };
  }

  // Las escrituras del espejo van por `exclusivo()`: cada enqueue dispara un
  // envio, y una escritura suelta encima de su transaccion la revienta.
  private async actualizarEspejo(guid: string, c: CambiosTarea): Promise<void> {
    await this.database.exclusivo(async () => {
      const db = await this.database.abrir();
      await db.run(
        `UPDATE am_persona_local SET lote_id = ?, subtarea_id = ?, modulos = ? WHERE guid = ?;`,
        [c.loteId, c.subtareaId, c.moduloIds.join(','), guid],
      );
      await this.database.persistir();
    });
  }

  private async borrarEspejo(guid: string): Promise<void> {
    await this.database.exclusivo(async () => {
      const db = await this.database.abrir();
      await db.run(`DELETE FROM am_persona_local WHERE guid = ?;`, [guid]);
      await this.database.persistir();
    });
  }
}
