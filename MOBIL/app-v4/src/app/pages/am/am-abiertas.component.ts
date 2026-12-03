import { Component, OnInit, inject, output, signal } from '@angular/core';
import {
  IonDatetime,
  IonDatetimeButton,
  IonIcon,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonSpinner,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { createOutline, lockClosedOutline } from 'ionicons/icons';

import {
  BorradorCierreService,
  TipoBorrador,
} from '../../core/captura/borrador-cierre.service';
import { EdicionAmService, TareaAbierta } from '../../core/captura/edicion-am.service';
import { FechaService } from '../../core/captura/fecha.service';

/**
 * Tareas AM abiertas cargadas en este equipo, una tarjeta por tarea (como el
 * PM). Tocar una la abre para editar. Primero se pinta lo local y despues se
 * confirma contra el servidor, para no esperar la red con la pantalla vacia.
 */
@Component({
  selector: 'app-am-abiertas',
  standalone: true,
  // Mismos banners y textos que la captura.
  styleUrls: ['./am.page.scss'],
  imports: [IonDatetime, IonDatetimeButton, IonIcon, IonItem, IonLabel, IonList, IonModal, IonSpinner],
  template: `
    <ion-list inset="true">
      <ion-item>
        <ion-label>Fecha de proceso</ion-label>
        <ion-datetime-button slot="end" datetime="fechaAbiertas"></ion-datetime-button>
      </ion-item>
    </ion-list>
    <ion-modal [keepContentsMounted]="true">
      <ng-template>
        <ion-datetime
          id="fechaAbiertas"
          presentation="date"
          locale="es-EC"
          [showDefaultButtons]="true"
          doneText="Listo"
          cancelText="Cancelar"
          [value]="fecha()"
          [min]="limites.min"
          [max]="limites.max"
          (ionChange)="setFecha($any($event.detail).value)"
        ></ion-datetime>
      </ng-template>
    </ion-modal>

    @if (verificando()) {
      <div class="banner info"><ion-spinner name="dots"></ion-spinner> Confirmando con el servidor…</div>
    } @else if (!verificado() && tareas().length > 0) {
      <div class="banner aviso">
        Sin conexión con el servidor: alguna de estas tareas puede haberse cerrado en otro equipo.
      </div>
    }

    @if (tareas().length === 0 && !cargando()) {
      <div class="banner info">
        No hay tareas AM abiertas de este día cargadas en este equipo.
      </div>
    }

    @for (t of tareas(); track t.clave) {
      <ion-list inset="true" class="tarjeta-abierta">
        <ion-item button="true" [detail]="!bloqueo(t)" (click)="abrir(t)">
          <ion-icon slot="start" [name]="bloqueo(t) ? 'lock-closed-outline' : 'create-outline'"></ion-icon>
          <ion-label>
            <strong class="lote-revision">{{ t.lote }}@if (t.modulos) { · Mód. {{ t.modulos }} }</strong>
            <p>{{ t.tarea ? t.tarea + ' / ' : '' }}{{ t.subtarea }}</p>
            <p>{{ t.personas.length }} persona(s) · {{ t.fechaProceso.slice(11, 16) }}</p>
            @if (sinEnviar(t) > 0) {
              <p class="pendiente">{{ sinEnviar(t) }} sin enviar</p>
            }
            @if (bloqueo(t); as b) {
              <p class="en-curso">{{ b === 'cosecha' ? 'Cosecha' : 'PM' }} en curso: no se puede editar</p>
            }
          </ion-label>
        </ion-item>
      </ion-list>
    }
  `,
})
export class AmAbiertasComponent implements OnInit {
  private readonly edicion = inject(EdicionAmService);
  private readonly fechas = inject(FechaService);
  private readonly borradores = inject(BorradorCierreService);
  private readonly toast = inject(ToastController);

  readonly editar = output<TareaAbierta>();

  readonly fecha = signal('');
  readonly tareas = signal<TareaAbierta[]>([]);
  readonly cargando = signal(false);
  readonly verificando = signal(false);
  readonly verificado = signal(true);
  /** am_guid con Cosecha o PM a medio escribir en este equipo (Kevin, 2026-12-02). */
  readonly enCierre = signal<Map<string, TipoBorrador>>(new Map());
  readonly limites = this.fechas.limites('am', false);
  private consulta = 0;

  constructor() {
    addIcons({ createOutline, lockClosedOutline });
  }

  bloqueo(t: TareaAbierta): TipoBorrador | null {
    const m = this.enCierre();
    for (const p of t.personas) {
      const tipo = m.get(p.amGuid);
      if (tipo) return tipo;
    }
    return null;
  }

  /**
   * Editar un AM con un cierre a medio escribir dejaria ese borrador colgando
   * de personas o modulos que ya no estan. Se envia o se descarta primero.
   */
  async abrir(t: TareaAbierta): Promise<void> {
    this.enCierre.set(await this.borradores.amGuidsConBorrador());
    const b = this.bloqueo(t);
    if (!b) {
      this.editar.emit(t);
      return;
    }
    const pantalla = b === 'cosecha' ? 'Cosecha' : 'PM';
    const aviso = await this.toast.create({
      message:
        `Esta tarea tiene un ${pantalla} en curso en este equipo. ` +
        `Envíalo, o quita a las personas en ${pantalla}, para poder editarla.`,
      duration: 4500,
      position: 'bottom',
    });
    await aviso.present();
  }

  async ngOnInit(): Promise<void> {
    this.fecha.set(this.fechas.soloFecha(this.fechas.ahoraLocal()));
    await this.cargar();
  }

  setFecha(valor: string | string[] | null | undefined): void {
    if (typeof valor === 'string' && valor) {
      this.fecha.set(valor.slice(0, 10));
      void this.cargar();
    }
  }

  sinEnviar(t: TareaAbierta): number {
    return t.personas.filter((p) => p.estado !== 'ENVIADO').length;
  }

  async cargar(): Promise<void> {
    const n = ++this.consulta;
    const fecha = this.fecha();
    this.cargando.set(true);
    this.enCierre.set(await this.borradores.amGuidsConBorrador());
    const local = await this.edicion.listar(fecha, false);
    if (n !== this.consulta) return;
    this.tareas.set(local.tareas);
    this.cargando.set(false);

    if (!local.tareas.some((t) => t.personas.some((p) => p.estado === 'ENVIADO'))) {
      this.verificado.set(true);
      return;
    }
    this.verificando.set(true);
    const r = await this.edicion.listar(fecha, true);
    if (n !== this.consulta) return;
    this.verificando.set(false);
    this.verificado.set(r.verificado);
    if (r.verificado) {
      this.tareas.set(r.tareas);
    }
  }
}
