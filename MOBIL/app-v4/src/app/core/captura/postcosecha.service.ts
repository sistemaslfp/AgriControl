import { Injectable, inject } from '@angular/core';

import { ApiService, DiaPendienteApi, PartidaApi } from '../api/api.service';
import { AppConfigService, KV } from '../config/app-config.service';
import { DatabaseService } from '../db/database.service';

/**
 * Espejo local de postcosecha.
 *
 * Existe por dos cosas que el servidor no puede cubrir:
 *
 * 1. Un registro capturado **sin señal** todavía no tiene `lot_code` —lo
 *    asigna el servidor— y aun así el supervisor tiene que poder seguir con
 *    el presecado y el fermentado (Kevin, 2026-09-05).
 * 2. Las etapas y análisis ya cargados en ESTE equipo, **con sus datos**, para
 *    poder mostrarlos al volver a una etapa antes de que llegue el ACK.
 *
 * Desde v0.1.65 el `lot_code` SI se guarda aqui (lo escribe el ACK): sin
 * esto, sin red no habia forma de ver el numero de una partida ya enviada.
 * Mientras no hay ACK se muestra un numero provisional calculado en el equipo;
 * el definitivo lo da el servidor en orden de llegada.
 *
 * 3. Los dias de cosecha sin partida (`cat_cosecha_pendiente`), bajados al
 *    abrir la app y con Actualizar Maestros, para abrir una partida sin red.
 */

export interface RegistroLocal {
  guid: string;
  fechaCosecha: string;
  fechaInicio: string;
  supervisorId: number;
  supervisor: string | null;
  pesoLote: number;
  pesoMallas: number;
  cosechas: number;
  cerrada: boolean;
  /** El numero que dio el servidor; null hasta el ACK. */
  lotCode?: string | null;
  /** El que se calculo en el equipo al abrir la partida. */
  lotCodeProvisional?: string | null;
  cosechaIds?: number[];
  /** Cosechas de este equipo que entraron sin id de servidor, por su guid. */
  cosechaGuids?: string[];
}

/** Dias de cosecha disponibles y de cuando es la lista. */
export interface DiasPendientes {
  dias: DiaPendienteApi[];
  /** ISO de la ultima descarga; null si nunca se bajaron. */
  descargadoAt: string | null;
}

export interface EtapaLocal {
  etapa: string;
  inicio: string | null;
  fin: string | null;
  comentario: string | null;
}

/** Lo capturado en este equipo para un registro. */
export interface CargadoLocal {
  etapas: Map<string, EtapaLocal>;
  calidades: Map<string, Record<string, unknown>>;
}

@Injectable({ providedIn: 'root' })
export class PostcosechaService {
  private readonly database = inject(DatabaseService);
  private readonly api = inject(ApiService);
  private readonly config = inject(AppConfigService);

  async registrarProceso(p: RegistroLocal): Promise<void> {
    const db = await this.database.abrir();
    await db.run(
      `INSERT OR REPLACE INTO pc_proceso_local
         (guid, fecha_cosecha, fecha_inicio, supervisor_id, supervisor,
          peso_lote, peso_mallas, cosechas, cerrada, created_at,
          lot_code, lot_code_provisional, cosecha_ids, cosecha_guids)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [p.guid, p.fechaCosecha, p.fechaInicio, p.supervisorId, p.supervisor,
       p.pesoLote, p.pesoMallas, p.cosechas, p.cerrada ? 1 : 0, new Date().toISOString(),
       p.lotCode ?? null, p.lotCodeProvisional ?? null, (p.cosechaIds ?? []).join(','),
       (p.cosechaGuids ?? []).join(',')],
    );
    await this.database.persistir();
  }

  // ------------------------------------------------------------------
  // Dias de cosecha sin partida (v0.1.65)
  // ------------------------------------------------------------------

  /**
   * Baja TODOS los dias pendientes y los guarda. Se llama al abrir la app y
   * con Actualizar Maestros. Sin red devuelve false y deja la lista anterior.
   */
  async refrescarPendientes(): Promise<boolean> {
    try {
      const r = await this.api.postcosechaPendientes();
      await this.guardarPendientes(r.dias);
      return true;
    } catch {
      return false;
    }
  }

  async guardarPendientes(dias: DiaPendienteApi[]): Promise<void> {
    await this.database.exclusivo(async () => {
      const db = await this.database.abrir();
      await db.run('DELETE FROM cat_cosecha_pendiente;', []);
      for (const d of dias) {
        await db.run(
          `INSERT OR REPLACE INTO cat_cosecha_pendiente
             (fecha, cosechas, sacos, peso, cosecha_ids, seq_usado, cosecha_guids)
           VALUES (?, ?, ?, ?, ?, ?, ?);`,
          [d.fecha, d.cosechas, d.sacos, d.peso, d.cosecha_ids.join(','), d.seq_usado ?? 0,
           (d.cosecha_guids ?? []).join(',')],
        );
      }
      await this.config.set(KV.PC_PENDIENTES_AT, new Date().toISOString());
      await this.database.persistir();
    });
  }

  /** La ultima lista bajada, sin filtrar. */
  async pendientesGuardados(): Promise<DiasPendientes> {
    const db = await this.database.abrir();
    const r = await db.query(
      `SELECT fecha, cosechas, sacos, peso, cosecha_ids, seq_usado, cosecha_guids
         FROM cat_cosecha_pendiente ORDER BY fecha;`,
    );
    const dias = ((r.values ?? []) as Record<string, unknown>[]).map((f) => ({
      fecha: String(f['fecha']),
      cosechas: Number(f['cosechas']),
      sacos: Number(f['sacos']),
      peso: Number(f['peso']),
      cosecha_ids: String(f['cosecha_ids'] ?? '')
        .split(',')
        .map(Number)
        .filter((x) => x > 0),
      seq_usado: Number(f['seq_usado'] ?? 0),
      cosecha_guids: String(f['cosecha_guids'] ?? '')
        .split(',')
        .filter((x) => x.length > 0),
    }));
    return { dias, descargadoAt: await this.config.get(KV.PC_PENDIENTES_AT) };
  }

  /**
   * Suma a la lista las cosechas capturadas en ESTE equipo que el servidor
   * todavia no conoce (v0.1.65): sin red, o enviadas despues de la ultima
   * descarga. Viajan por su guid (`cosecha_guids`) y el servidor las resuelve
   * al llegar; si alguna no llego todavia, la partida espera en la cola.
   *
   * Se excluyen las rechazadas (el servidor nunca las va a tener) y las
   * enviadas antes de la descarga que no vinieron en ella: esas ya entraron
   * en otra partida.
   */
  async conLasDeEsteEquipo(dias: DiaPendienteApi[], descargadoAt: string | null): Promise<DiaPendienteApi[]> {
    const db = await this.database.abrir();
    const r = await db.query(
      `SELECT guid, payload, estado, acked_at FROM sync_queue
        WHERE tipo = 'cosecha' AND estado IN ('PENDIENTE', 'ENVIANDO', 'ENVIADO');`,
    );
    const conocidas = new Set(dias.flatMap((d) => d.cosecha_guids ?? []));
    const porFecha = new Map<string, DiaPendienteApi>(dias.map((d) => [d.fecha, { ...d }]));
    for (const f of (r.values ?? []) as Record<string, unknown>[]) {
      const guid = String(f['guid']).toLowerCase();
      if (conocidas.has(guid)) continue;
      const estado = String(f['estado']);
      if (estado === 'ENVIADO') {
        const acked = f['acked_at'] == null ? null : String(f['acked_at']);
        if (!descargadoAt || !acked || acked <= descargadoAt) continue;
      }
      let p: Record<string, unknown> = {};
      try {
        p = JSON.parse(String(f['payload'])) as Record<string, unknown>;
      } catch {
        continue;
      }
      const sacos = Array.isArray(p['sacos']) ? (p['sacos'] as Record<string, unknown>[]) : [];
      if (sacos.length === 0) continue;
      // El dia de la cosecha es el de la tarea AM; la pantalla de cosecha
      // cierra con la fecha de esa tarea, que es la de hora_cierre.
      const fecha = String(p['hora_cierre'] ?? '').slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) continue;
      const peso = sacos.reduce((a, s) => a + Number(s['libras'] ?? 0), 0);
      const d = porFecha.get(fecha) ?? {
        fecha,
        cosechas: 0,
        sacos: 0,
        peso: 0,
        cosecha_ids: [],
        cosecha_guids: [],
        seq_usado: 0,
      };
      d.cosechas += 1;
      d.sacos += sacos.length;
      d.peso = Math.round((d.peso + peso) * 100) / 100;
      d.cosecha_guids = [...(d.cosecha_guids ?? []), guid];
      porFecha.set(fecha, d);
    }
    return [...porFecha.values()].sort((x, y) => x.fecha.localeCompare(y.fecha));
  }

  /**
   * Saca de la lista las cosechas que ya tomo una partida de ESTE equipo. El
   * servidor no puede saberlo mientras esa partida no llegue, y sin esto se
   * podria elegir dos veces el mismo dia sin red. El peso y los sacos del dia
   * se descuentan en proporcion: el detalle por cosecha no viaja.
   */
  async sinLasUsadasAqui(dias: DiaPendienteApi[]): Promise<DiaPendienteApi[]> {
    const db = await this.database.abrir();
    const r = await db.query(
      `SELECT cosecha_ids, cosecha_guids FROM pc_proceso_local;`,
    );
    const usadas = new Set<number>();
    const usadasG = new Set<string>();
    for (const f of (r.values ?? []) as Record<string, unknown>[]) {
      for (const x of String(f['cosecha_ids'] ?? '').split(',')) {
        if (Number(x) > 0) usadas.add(Number(x));
      }
      for (const g of String(f['cosecha_guids'] ?? '').split(',')) {
        if (g) usadasG.add(g.toLowerCase());
      }
    }
    if (usadas.size === 0 && usadasG.size === 0) return dias;
    return dias
      .map((d) => {
        const guids = d.cosecha_guids ?? [];
        // Con guids alineados a los ids (lista del servidor) se descuenta por
        // par; las propias sin id solo traen guid.
        const total = Math.max(d.cosecha_ids.length, guids.length);
        const quedanIds = d.cosecha_ids.filter(
          (i, k) => !usadas.has(i) && !(guids[k] && usadasG.has(guids[k])),
        );
        const quedanGuids = guids.filter(
          (g, k) => !usadasG.has(g) && !(d.cosecha_ids[k] !== undefined && usadas.has(d.cosecha_ids[k])),
        );
        const quedan = Math.max(quedanIds.length, quedanGuids.length);
        if (quedan === total) return d;
        const f = total === 0 ? 0 : quedan / total;
        return {
          ...d,
          cosecha_ids: quedanIds,
          cosecha_guids: quedanGuids,
          cosechas: quedan,
          peso: Math.round(d.peso * f * 100) / 100,
          sacos: Math.round(d.sacos * f),
        };
      })
      .filter((d) => d.cosechas > 0);
  }

  /**
   * Numero de partida provisional, `dddnnaa`, con la misma regla que
   * pc_lot_code() de V4.php: dia juliano de la cosecha, consecutivo y anio.
   * El consecutivo es el siguiente al mayor conocido: el ultimo del servidor
   * (seq_usado de la lista bajada) o el de otra partida de este equipo para el
   * mismo dia. Si dos equipos abren sin red una partida del mismo dia, el
   * servidor los numera en orden de llegada y uno de los dos cambia.
   */
  async proponerLotCode(fechaCosecha: string, seqServidor: number): Promise<string> {
    const { ddd, aa } = LotCode.partes(fechaCosecha);
    const db = await this.database.abrir();
    const r = await db.query(
      `SELECT COALESCE(lot_code, lot_code_provisional) AS lc FROM pc_proceso_local
        WHERE COALESCE(lot_code, lot_code_provisional) LIKE ?;`,
      [`${ddd}__${aa}`],
    );
    let max = seqServidor;
    for (const f of (r.values ?? []) as Record<string, unknown>[]) {
      const nn = Number(String(f['lc']).slice(3, 5));
      if (nn > max) max = nn;
    }
    return `${ddd}${String(Math.min(max + 1, 99)).padStart(2, '0')}${aa}`;
  }

  async registrarEtapa(
    procesoGuid: string,
    etapa: string,
    inicio: string,
    fin: string | null,
    comentario: string | null,
  ): Promise<void> {
    const db = await this.database.abrir();
    await db.run(
      `INSERT OR REPLACE INTO pc_etapa_local
         (proceso_guid, etapa, inicio, fin, comentario, created_at)
       VALUES (?, ?, ?, ?, ?, ?);`,
      [procesoGuid, etapa, inicio, fin, comentario, new Date().toISOString()],
    );
    await this.database.persistir();
  }

  async registrarCalidad(
    procesoGuid: string,
    etapa: string,
    datos: Record<string, unknown>,
  ): Promise<void> {
    const db = await this.database.abrir();
    await db.run(
      `INSERT OR REPLACE INTO pc_calidad_local (proceso_guid, etapa, datos, created_at)
       VALUES (?, ?, ?, ?);`,
      [procesoGuid, etapa, JSON.stringify(datos), new Date().toISOString()],
    );
    await this.database.persistir();
  }

  // ------------------------------------------------------------------
  // Numero de partida: que no se pierda sin red (v0.1.65)
  // ------------------------------------------------------------------

  /**
   * Las partidas con ACK anterior a v0.1.65 tienen el numero solo en
   * `sync_queue.meta` (lotCode): se copia al espejo para verlo sin red.
   */
  async rellenarLotCodesDeCola(): Promise<void> {
    const db = await this.database.abrir();
    const r = await db.query(
      `SELECT q.guid, q.meta FROM sync_queue q
         JOIN pc_proceso_local p ON p.guid = q.guid
        WHERE q.tipo = 'pc_proceso' AND p.lot_code IS NULL AND q.meta LIKE '%lotCode":"%';`,
    );
    let cambios = 0;
    for (const f of (r.values ?? []) as Record<string, unknown>[]) {
      try {
        const m = JSON.parse(String(f['meta'])) as { lotCode?: string | null };
        if (m.lotCode) {
          await db.run(`UPDATE pc_proceso_local SET lot_code = ? WHERE guid = ?;`, [
            m.lotCode,
            String(f['guid']),
          ]);
          cambios++;
        }
      } catch {
        // meta ilegible: se queda como estaba
      }
    }
    if (cambios > 0) await this.database.persistir();
  }

  async fijarLotCode(guid: string, lotCode: string): Promise<void> {
    const db = await this.database.abrir();
    await db.run(`UPDATE pc_proceso_local SET lot_code = ? WHERE guid = ?;`, [lotCode, guid]);
    await this.database.persistir();
  }

  /** La ultima lista de partidas abiertas del servidor, para verla sin red. */
  async guardarAbiertasServidor(partidas: PartidaApi[]): Promise<void> {
    await this.config.set(KV.PC_ABIERTAS_JSON, JSON.stringify(partidas));
    await this.config.set(KV.PC_ABIERTAS_AT, new Date().toISOString());
  }

  async abiertasServidorGuardadas(): Promise<{ partidas: PartidaApi[]; at: string | null }> {
    const crudo = await this.config.get(KV.PC_ABIERTAS_JSON);
    let partidas: PartidaApi[] = [];
    try {
      partidas = crudo ? (JSON.parse(crudo) as PartidaApi[]) : [];
    } catch {
      partidas = [];
    }
    return { partidas, at: await this.config.get(KV.PC_ABIERTAS_AT) };
  }

  /** Estado en la cola del pc_proceso de cada partida local. */
  async estadoEnCola(
    guids: string[],
  ): Promise<Map<string, { estado: string; motivo: string | null; intentos: number }>> {
    const mapa = new Map<string, { estado: string; motivo: string | null; intentos: number }>();
    if (guids.length === 0) return mapa;
    const db = await this.database.abrir();
    const marcas = guids.map(() => '?').join(',');
    const r = await db.query(
      `SELECT guid, estado, motivo_rechazo, intentos FROM sync_queue
        WHERE tipo = 'pc_proceso' AND guid IN (${marcas});`,
      guids,
    );
    for (const f of (r.values ?? []) as Record<string, unknown>[]) {
      mapa.set(String(f['guid']), {
        estado: String(f['estado']),
        motivo: f['motivo_rechazo'] == null ? null : String(f['motivo_rechazo']),
        intentos: Number(f['intentos'] ?? 0),
      });
    }
    return mapa;
  }

  /** Payload de pc_proceso armado desde el espejo, para reenviarlo. */
  async payloadDesdeEspejo(guid: string): Promise<Record<string, unknown> | null> {
    const db = await this.database.abrir();
    const r = await db.query(
      `SELECT supervisor_id, fecha_inicio, peso_mallas, cosecha_ids, cosecha_guids
         FROM pc_proceso_local WHERE guid = ? LIMIT 1;`,
      [guid],
    );
    const f = (r.values ?? [])[0] as Record<string, unknown> | undefined;
    if (!f) return null;
    const ids = String(f['cosecha_ids'] ?? '').split(',').map(Number).filter((x) => x > 0);
    const guids = String(f['cosecha_guids'] ?? '').split(',').filter((x) => x.length > 0);
    if (ids.length === 0 && guids.length === 0) return null;
    return {
      supervisor_id: Number(f['supervisor_id']),
      fecha_inicio: String(f['fecha_inicio']),
      peso_mallas: Number(f['peso_mallas']),
      cosecha_ids: ids,
      ...(guids.length > 0 ? { cosecha_guids: guids } : {}),
      comentario: '',
    };
  }

  /** El peso final cierra el registro: deja de estar abierto también aquí. */
  async cerrarProceso(procesoGuid: string): Promise<void> {
    const db = await this.database.abrir();
    await db.run(`UPDATE pc_proceso_local SET cerrada = 1 WHERE guid = ?;`, [procesoGuid]);
    await this.database.persistir();
  }

  /** Registros capturados en este equipo que siguen abiertos. */
  async abiertosLocales(): Promise<RegistroLocal[]> {
    const db = await this.database.abrir();
    const r = await db.query(
      `SELECT guid, fecha_cosecha, fecha_inicio, supervisor_id, supervisor,
              peso_lote, peso_mallas, cosechas, cerrada,
              lot_code, lot_code_provisional, cosecha_ids, cosecha_guids
         FROM pc_proceso_local WHERE cerrada = 0 ORDER BY created_at;`,
    );
    return ((r.values ?? []) as Record<string, unknown>[]).map((f) => ({
      guid: String(f['guid']),
      fechaCosecha: String(f['fecha_cosecha']),
      fechaInicio: String(f['fecha_inicio']),
      supervisorId: Number(f['supervisor_id']),
      supervisor: f['supervisor'] === null ? null : String(f['supervisor']),
      pesoLote: Number(f['peso_lote']),
      pesoMallas: Number(f['peso_mallas']),
      cosechas: Number(f['cosechas']),
      cerrada: Number(f['cerrada']) === 1,
      lotCode: f['lot_code'] == null ? null : String(f['lot_code']),
      lotCodeProvisional:
        f['lot_code_provisional'] == null ? null : String(f['lot_code_provisional']),
      cosechaIds: String(f['cosecha_ids'] ?? '')
        .split(',')
        .map(Number)
        .filter((x) => x > 0),
      cosechaGuids: String(f['cosecha_guids'] ?? '')
        .split(',')
        .filter((x) => x.length > 0),
    }));
  }

  /** Etapas y análisis ya cargados en este equipo, con sus datos. */
  async cargadoLocal(procesoGuid: string): Promise<CargadoLocal> {
    const db = await this.database.abrir();
    const e = await db.query(
      `SELECT etapa, inicio, fin, comentario FROM pc_etapa_local WHERE proceso_guid = ?;`,
      [procesoGuid],
    );
    const c = await db.query(
      `SELECT etapa, datos FROM pc_calidad_local WHERE proceso_guid = ?;`,
      [procesoGuid],
    );

    const etapas = new Map<string, EtapaLocal>();
    for (const f of (e.values ?? []) as Record<string, unknown>[]) {
      etapas.set(String(f['etapa']), {
        etapa: String(f['etapa']),
        inicio: f['inicio'] == null ? null : String(f['inicio']),
        fin: f['fin'] == null ? null : String(f['fin']),
        comentario: f['comentario'] == null ? null : String(f['comentario']),
      });
    }

    const calidades = new Map<string, Record<string, unknown>>();
    for (const f of (c.values ?? []) as Record<string, unknown>[]) {
      let datos: Record<string, unknown> = {};
      try {
        datos = f['datos'] ? (JSON.parse(String(f['datos'])) as Record<string, unknown>) : {};
      } catch {
        // Un JSON ilegible no puede tumbar la pantalla: se muestra sin datos.
        datos = {};
      }
      calidades.set(String(f['etapa']), datos);
    }
    return { etapas, calidades };
  }
}

/** Partes del `dddnnaa` a partir de la fecha de cosecha (YYYY-MM-DD). */
export const LotCode = {
  partes(fecha: string): { ddd: string; aa: string } {
    const [y, m, d] = fecha.slice(0, 10).split('-').map(Number);
    const dia = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86400000) + 1;
    return { ddd: String(dia).padStart(3, '0'), aa: String(y % 100).padStart(2, '0') };
  },
};
