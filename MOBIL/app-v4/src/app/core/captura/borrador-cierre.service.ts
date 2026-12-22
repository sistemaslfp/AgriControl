import { Injectable, inject } from '@angular/core';
import { App } from '@capacitor/app';
import { PluginListenerHandle } from '@capacitor/core';

import { DatabaseService } from '../db/database.service';
import { AsignacionAmLocal } from './asignaciones.service';

export type TipoBorrador = 'cosecha' | 'pm';

/** Lo comun a todas las personas del formulario. */
export interface CabeceraBorrador {
  horaCierre: string;
  fincaId: number | null;
  fincaNombre: string | null;
  responsableId: number | null;
  responsableNombre: string | null;
  retroactivo: boolean;
  justificacion: string;
}

export interface BorradorCierre<T> {
  tipo: TipoBorrador;
  amGuid: string;
  personalId: number;
  fecha: string;
  asignacion: AsignacionAmLocal;
  cabecera: CabeceraBorrador;
  datos: T;
  actualizado: string;
}

export interface DiaConBorrador {
  fecha: string;
  personas: number;
}

/**
 * Lo escrito en Cosecha o PM antes de enviar (Kevin, 2026-12-02): si Android
 * mata la app a mitad de un pesaje, lo tecleado sobrevive. Vive solo en este
 * equipo y NUNCA viaja a /v4/sync. Dura hasta que se envia o hasta que el
 * supervisor quita a la persona del formulario.
 */
@Injectable({ providedIn: 'root' })
export class BorradorCierreService {
  private readonly database = inject(DatabaseService);

  async guardar<T>(
    tipo: TipoBorrador,
    fecha: string,
    cabecera: CabeceraBorrador,
    filas: { asignacion: AsignacionAmLocal; datos: T }[],
  ): Promise<void> {
    if (filas.length === 0) return;
    const db = await this.database.abrir();
    const ahora = new Date().toISOString();
    await this.database.exclusivo(async () => {
      for (const f of filas) {
        await db.run(
          `INSERT OR REPLACE INTO cierre_borrador
             (tipo, am_guid, personal_id, fecha, asignacion, cabecera, datos, actualizado)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            tipo,
            f.asignacion.amGuid,
            f.asignacion.personalId,
            fecha,
            JSON.stringify(f.asignacion),
            JSON.stringify(cabecera),
            JSON.stringify(f.datos),
            ahora,
          ],
        );
      }
      await this.database.persistir();
    });
  }

  async descartar(tipo: TipoBorrador, claves: { amGuid: string; personalId: number }[]): Promise<void> {
    if (claves.length === 0) return;
    const db = await this.database.abrir();
    await this.database.exclusivo(async () => {
      for (const k of claves) {
        await db.run(
          `DELETE FROM cierre_borrador WHERE tipo = ? AND am_guid = ? AND personal_id = ?;`,
          [tipo, k.amGuid, k.personalId],
        );
      }
      await this.database.persistir();
    });
  }

  async deFecha<T>(tipo: TipoBorrador, fecha: string): Promise<BorradorCierre<T>[]> {
    const db = await this.database.abrir();
    const r = await db.query(
      `SELECT * FROM cierre_borrador WHERE tipo = ? AND fecha = ? ORDER BY actualizado;`,
      [tipo, fecha],
    );
    return (r.values ?? []).flatMap((v) => {
      try {
        return [
          {
            tipo,
            amGuid: String(v.am_guid),
            personalId: Number(v.personal_id),
            fecha: String(v.fecha),
            asignacion: JSON.parse(v.asignacion) as AsignacionAmLocal,
            cabecera: JSON.parse(v.cabecera) as CabeceraBorrador,
            datos: JSON.parse(v.datos) as T,
            actualizado: String(v.actualizado),
          },
        ];
      } catch {
        return [];
      }
    });
  }

  async dias(tipo: TipoBorrador): Promise<DiaConBorrador[]> {
    const db = await this.database.abrir();
    const r = await db.query(
      `SELECT fecha, COUNT(*) AS n FROM cierre_borrador WHERE tipo = ?
        GROUP BY fecha ORDER BY fecha DESC;`,
      [tipo],
    );
    return (r.values ?? []).map((v) => ({ fecha: String(v.fecha), personas: Number(v.n) }));
  }

  /** am_guid con algo escrito en Cosecha o PM: esos AM no se editan. */
  async amGuidsConBorrador(): Promise<Map<string, TipoBorrador>> {
    const db = await this.database.abrir();
    const r = await db.query(`SELECT DISTINCT am_guid, tipo FROM cierre_borrador;`, []);
    return new Map((r.values ?? []).map((v) => [String(v.am_guid), v.tipo as TipoBorrador]));
  }
}

/**
 * Guarda con retardo mientras se escribe y de inmediato cuando la app pasa a
 * segundo plano, que es el ultimo aviso antes de que Android pueda matarla.
 */
export class Autoguardado {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private pendiente: (() => Promise<void>) | null = null;
  private listener: PluginListenerHandle | null = null;

  constructor(private readonly ms = 600) {
    void App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) void this.ya();
    }).then((h) => (this.listener = h));
  }

  programar(fn: () => Promise<void>): void {
    this.pendiente = fn;
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.ya(), this.ms);
  }

  async ya(): Promise<void> {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const fn = this.pendiente;
    this.pendiente = null;
    if (fn) await fn();
  }

  /** Lo programado ya no se escribe: lo que iba a guardar se acaba de enviar. */
  cancelar(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    this.pendiente = null;
  }

  async cerrar(): Promise<void> {
    await this.ya();
    await this.listener?.remove();
  }
}
