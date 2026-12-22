import { Injectable, inject } from '@angular/core';

import { CatalogQueryService, OpcionCatalogo } from '../catalog/catalog-query.service';
import { DatabaseService } from '../db/database.service';
import { FechaService } from './fecha.service';

/**
 * "¿Esta persona ya tiene una tarea AM abierta?"
 *
 * Regla de negocio (Kevin, 2026-08-31): una persona no puede estar en dos
 * tareas AM a la vez; la anterior tiene que cerrarse con un PM antes de
 * reasignarla.
 *
 * ALCANCE REAL, sin adornos — esto es lo que el teléfono puede sostener hoy:
 *
 * 1. Dentro de un mismo formulario AM: **bloqueo duro**. La misma persona en
 *    dos tareas del mismo AM es siempre un error de captura, y se resuelve
 *    sin consultar nada.
 * 2. Entre formularios, en ESTE equipo: **aviso que exige confirmar**. Se
 *    muestra el AM anterior (hora, lote, subtarea) y el responsable decide.
 * 3. Entre equipos: **no se cubre**. Un AM cargado en otra tablet es
 *    invisible aquí, y offline no hay a quién preguntarle.
 *
 * Por qué aviso y no bloqueo en el caso 2, con datos y no con opinión: en la
 * ventana de agosto (590 AM reales) hubo **9 reasignaciones legítimas** de la
 * misma persona el mismo día sin un PM que cerrara la anterior. Un bloqueo
 * duro las habría impedido en el campo. Los otros 61 casos de repetición son
 * reintentos exactos de la app vieja (misma hora, mismo lote, misma
 * subtarea), o sea el pendiente #Limpieza, no reasignaciones.
 *
 * La validación de verdad exige `reg_pm.am_id` (o equivalente) y un endpoint
 * de AM abiertos. Es un paso propio, posterior a estas pantallas.
 *
 * Definición de "cerrado" que se usa aquí, la misma que mejor calzó contra los
 * datos reales (533 de 590 AM de agosto): existe un PM del mismo
 * (persona, fecha, lote, subtarea).
 */

/** Una asignación AM abierta, venga del servidor o del espejo local. */
export interface AsignacionAmLocal {
  amGuid: string;
  /**
   * Guid del formulario del que salio esta persona. Lo comparten las N
   * personas capturadas juntas y es lo que agrupa la lista de la pantalla PM.
   * `null` cuando la fila no salio de ningun formulario (filas migradas con
   * origen 'mig-pm'): la pantalla las trata como grupo de una sola persona.
   */
  capturaGuid: string | null;
  /** null cuando sale del espejo local: ese id lo asigna el servidor. */
  amPersonalId: number | null;
  personalId: number;
  trabajador: string;
  fechaProceso: string;
  loteId: number;
  lote: string;
  subtareaId: number;
  subtarea: string;
  /** "3, 4" o '' si el lote no trabaja por módulos. */
  modulos: string;
  /** Los ids de `modulos`. Lo usa Cosecha para asignar cada saco. */
  moduloIds?: number[];
  unidadLabor: string | null;
  /**
   * HH:MM en que se abrio el AM. Del servidor sale de `fecha_proceso`; del
   * espejo local, del momento en que se capturo. `null` cuando no hay hora
   * util (las filas migradas traen 00:00:00).
   */
  horaApertura: string | null;
  /**
   * Finca del AM. Solo la trae el servidor: el espejo local no guarda finca,
   * porque la lista local nunca se filtro por ella.
   */
  fincaId: number | null;
  origen: 'servidor' | 'local';
  /**
   * Estado del AM en la cola de ESTE equipo (solo filas locales). `null` si
   * ya no esta en la cola: se envio y se purgo, o se descarto.
   */
  estadoCola?: string | null;
}

/**
 * Opciones del selector de personas de una tarea, con id = POSICION en la
 * lista y no `personalId`.
 *
 * Con el id por persona, la misma persona dos veces en la tarea (un AM local
 * huerfano y el del servidor, o dos capturas) compartia el id: marcar una
 * marcaba la otra y se enviaban dos cierres contra el mismo trabajador. Con la
 * posicion cada fila se elige sola. El llamador guarda el arreglo con el que
 * abrio la ventana para traducir las posiciones de vuelta.
 */
export function opcionesDePersonas(asignaciones: AsignacionAmLocal[]): OpcionCatalogo[] {
  const veces = new Map<number, number>();
  for (const a of asignaciones) {
    veces.set(a.personalId, (veces.get(a.personalId) ?? 0) + 1);
  }
  return asignaciones.map((a, i) => {
    const partes: string[] = [];
    if (a.origen === 'local') {
      partes.push('Cargada en este equipo, sin enviar');
    }
    if ((veces.get(a.personalId) ?? 0) > 1) {
      partes.push(
        a.horaApertura ? `Repetida · abierta a las ${a.horaApertura}` : 'Repetida · sin hora de apertura',
      );
    }
    return {
      id: i,
      nombre: a.trabajador,
      detalle: partes.length > 0 ? partes.join(' · ') : undefined,
    };
  });
}

export interface AmAbierto {
  guid: string;
  personalId: number;
  fecha: string;
  loteId: number;
  subtareaId: number;
  createdAt: string;
  /** Resuelto para el mensaje: "Lote 4 · DESHIERBA a las 06:34". */
  descripcion: string;
}

@Injectable({ providedIn: 'root' })
export class AsignacionesService {
  /** Se conservan dos meses: lo justo para el aviso, no un histórico. */
  private static readonly RETENCION_DIAS = 60;

  private readonly database = inject(DatabaseService);
  private readonly catalogo = inject(CatalogQueryService);
  private readonly fechas = inject(FechaService);

  /** Se llama al encolar cada tarea AM, con el guid ya asignado. */
  /**
   * Un registro = una persona. El guid identifica a esa persona en esa tarea,
   * y es el mismo `am_guid` con el que el cierre la va a encontrar.
   */
  async registrarAm(
    guid: string,
    fecha: string,
    loteId: number,
    subtareaId: number,
    personalId: number,
    moduloIds: number[] = [],
    capturaGuid: string | null = null,
  ): Promise<void> {
    const db = await this.database.abrir();
    await db.run(
      `INSERT OR REPLACE INTO am_persona_local
         (guid, personal_id, fecha, lote_id, subtarea_id, created_at, modulos, captura_guid)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        guid,
        personalId,
        fecha,
        loteId,
        subtareaId,
        new Date().toISOString(),
        moduloIds.join(','),
        capturaGuid,
      ],
    );
    await this.database.persistir();
  }

  /** Se llama al encolar cada tarea PM: es lo que cierra una asignación. */
  async registrarPm(
    guid: string,
    trabajadorId: number,
    fecha: string,
    loteId: number,
    subtareaId: number,
  ): Promise<void> {
    const db = await this.database.abrir();
    await db.run(
      `INSERT OR REPLACE INTO pm_cierre_local
         (guid, trabajador_id, fecha, lote_id, subtarea_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?);`,
      [guid, trabajadorId, fecha, loteId, subtareaId, new Date().toISOString()],
    );
    await this.database.persistir();
  }

  /**
   * Deshace el cierre local de un PM.
   *
   * Un PM rechazado NO cerro nada en el servidor, pero el espejo local si lo
   * daba por cerrado: sin esto, la tarea desaparecia de la lista del PM y no
   * habia forma de volver a cerrarla sin red.
   */
  async olvidarPm(guid: string): Promise<void> {
    const db = await this.database.abrir();
    await db.run(`DELETE FROM pm_cierre_local WHERE guid = ?;`, [guid]);
    await this.database.persistir();
  }

  /**
   * AM de esa persona, ese día, sin PM que los cierre. Se limita al MISMO
   * día a propósito: en agosto 49 de 590 AM nunca recibieron un PM, así que
   * arrastrar días anteriores convertiría el aviso en ruido permanente.
   */
  async amAbiertosDe(personalId: number, fecha: string): Promise<AmAbierto[]> {
    const db = await this.database.abrir();
    const r = await db.query(
      `SELECT a.guid, a.personal_id, a.fecha, a.lote_id, a.subtarea_id, a.created_at
         FROM am_persona_local a
        WHERE a.personal_id = ? AND a.fecha = ?
          AND NOT EXISTS (
            SELECT 1 FROM sync_queue q WHERE q.guid = a.guid AND q.estado = 'RECHAZADO'
          )
          AND NOT EXISTS (
            SELECT 1 FROM pm_cierre_local p
             WHERE p.trabajador_id = a.personal_id
               AND p.fecha         = a.fecha
               AND p.lote_id       = a.lote_id
               AND p.subtarea_id   = a.subtarea_id
          )
        ORDER BY a.created_at;`,
      [personalId, fecha],
    );

    const filas = (r.values ?? []) as Record<string, unknown>[];
    const salida: AmAbierto[] = [];
    for (const f of filas) {
      const loteId = Number(f['lote_id']);
      const subtareaId = Number(f['subtarea_id']);
      const sub = await this.catalogo.subtarea(subtareaId);
      const hora = this.fechas.horaLocalDeIso(String(f['created_at']));
      salida.push({
        guid: String(f['guid']),
        personalId: Number(f['personal_id']),
        fecha: String(f['fecha']),
        loteId,
        subtareaId,
        createdAt: String(f['created_at']),
        descripcion: `Lote ${loteId} · ${sub?.nombre ?? 'subtarea ' + subtareaId} (cargado ${hora})`,
      });
    }
    return salida;
  }

  /** Igual que amAbiertosDe, pero para varias personas de una sola pasada. */
  async personasConAmAbierto(
    personalIds: number[],
    fecha: string,
  ): Promise<Map<number, AmAbierto[]>> {
    const mapa = new Map<number, AmAbierto[]>();
    for (const id of new Set(personalIds)) {
      const abiertos = await this.amAbiertosDe(id, fecha);
      if (abiertos.length > 0) {
        mapa.set(id, abiertos);
      }
    }
    return mapa;
  }

  /**
   * Asignaciones AM abiertas de esa fecha **según este teléfono**.
   *
   * Es el complemento offline de `GET /v4/am_abiertos`: el servidor solo
   * conoce los AM que ya recibió, así que un AM capturado hace cinco minutos
   * y todavía PENDIENTE en la cola **no aparece en su lista**. Sin esto, el
   * supervisor no podría cerrar por la tarde una tarea que él mismo cargó por
   * la mañana sin señal.
   *
   * `am_personal_id` viene en null: ese id lo asigna el servidor. El PM no lo
   * necesita — viaja con `am_guid` + `trabajador_id`, que el servidor
   * resuelve.
   */
  async abiertasLocales(fecha: string): Promise<AsignacionAmLocal[]> {
    const db = await this.database.abrir();
    const r = await db.query(
      `SELECT a.guid, a.personal_id, a.fecha, a.lote_id, a.subtarea_id, a.modulos,
              a.captura_guid, a.created_at, q.estado AS estado_cola
         FROM am_persona_local a
         LEFT JOIN sync_queue q ON q.guid = a.guid
        WHERE a.fecha = ?
          -- Un AM rechazado no existe en el servidor: cerrarlo se rechaza
          -- tambien. Si se corrige vuelve a PENDIENTE y reaparece solo.
          AND (q.estado IS NULL OR q.estado <> 'RECHAZADO')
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
    const filas = (r.values ?? []) as Record<string, unknown>[];
    const personalIds = filas.map((f) => Number(f['personal_id']));
    const nombres = await this.catalogo.nombresPersonal(personalIds);

    const salida: AsignacionAmLocal[] = [];
    for (const f of filas) {
      const loteId = Number(f['lote_id']);
      const subtareaId = Number(f['subtarea_id']);
      const sub = await this.catalogo.subtarea(subtareaId);
      const lote = await this.catalogo.lote(loteId);
      const ids = String(f['modulos'] ?? '')
        .split(',')
        .map((x) => Number(x))
        .filter((x) => x > 0);
      const nombresMod = await this.catalogo.nombresModulo(ids);
      salida.push({
        amGuid: String(f['guid']),
        capturaGuid: f['captura_guid'] == null ? null : String(f['captura_guid']),
        amPersonalId: null,
        personalId: Number(f['personal_id']),
        trabajador: nombres.get(Number(f['personal_id'])) ?? `#${f['personal_id']}`,
        fechaProceso: String(f['fecha']),
        loteId,
        lote: lote?.nombre ?? `Lote ${loteId}`,
        subtareaId,
        subtarea: sub?.nombre ?? `Subtarea ${subtareaId}`,
        modulos: ids.map((x) => nombresMod.get(x) ?? String(x)).join(', '),
        moduloIds: ids,
        unidadLabor: sub?.unidadLaborNombre ?? null,
        horaApertura: this.fechas.horaLocalDeIso(String(f['created_at'])),
        fincaId: null,
        origen: 'local',
        estadoCola: f['estado_cola'] == null ? null : String(f['estado_cola']),
      });
    }
    return salida;
  }

  /**
   * Con respuesta del servidor, el espejo local solo aporta lo que el servidor
   * TODAVIA no puede conocer: AM pendientes o en envio. Un AM ya confirmado lo
   * lista el servidor si sigue abierto; si no lo lista es que se cerro (quizas
   * desde otro equipo), y uno que ya no esta en la cola fue descartado. Antes
   * esos dos casos seguian apareciendo como "Cargada en este equipo, sin
   * enviar" y duplicaban a la persona.
   */
  soloSinConfirmar(locales: AsignacionAmLocal[]): AsignacionAmLocal[] {
    return locales.filter((a) => a.estadoCola === 'PENDIENTE' || a.estadoCola === 'ENVIANDO');
  }

  /** Higiene: el espejo local no es un histórico, se poda. */
  async purgarViejos(): Promise<void> {
    const limite = new Date(
      Date.now() - AsignacionesService.RETENCION_DIAS * 86400_000,
    ).toISOString();
    const db = await this.database.abrir();
    await db.run(`DELETE FROM am_persona_local WHERE created_at < ?;`, [limite]);
    await db.run(`DELETE FROM pm_cierre_local  WHERE created_at < ?;`, [limite]);
    await this.database.persistir();
  }
}
