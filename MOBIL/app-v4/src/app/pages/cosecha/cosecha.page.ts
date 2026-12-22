import {
  Component,
  OnDestroy,
  OnInit,
  computed,
  effect,
  inject,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import {
  IonBackButton,
  IonButton,
  IonButtons,
  IonChip,
  IonContent,
  IonDatetime,
  IonDatetimeButton,
  IonFooter,
  IonHeader,
  IonIcon,
  IonInput,
  IonItem,
  IonLabel,
  IonList,
  IonModal,
  IonNote,
  IonSegment,
  IonSegmentButton,
  IonSpinner,
  IonTitle,
  IonToolbar,
  ToastController,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  cloudOfflineOutline,
  cloudUploadOutline,
  personOutline,
  refreshOutline,
  removeOutline,
} from 'ionicons/icons';

import { ApiService } from '../../core/api/api.service';
import {
  AsignacionAmLocal,
  AsignacionesService,
  opcionesDePersonas,
} from '../../core/captura/asignaciones.service';
import {
  Autoguardado,
  BorradorCierre,
  BorradorCierreService,
  CabeceraBorrador,
  DiaConBorrador,
} from '../../core/captura/borrador-cierre.service';
import { AppConfigService } from '../../core/config/app-config.service';
import { BootstrapService } from '../../core/bootstrap/bootstrap.service';
import {
  CatalogQueryService,
  OpcionCatalogo,
  nombreLote,
} from '../../core/catalog/catalog-query.service';
import { ClockService } from '../../core/clock/clock.service';
import { FechaService } from '../../core/captura/fecha.service';
import { SyncQueueService } from '../../core/sync/sync-queue.service';
import { RegistroColaVista } from '../../core/sync/sync.models';
import { BarraPasosComponent, SwipePasosDirective } from '../../shared/pasos';
import { SelectorComponent } from '../../shared/selector.component';
import {
  RetroactivoComponent,
  justificacionCompleta,
  justificacionParaEnviar,
  problemasRetroactivo,
} from '../../shared/retroactivo.component';
import { CosechaResumenComponent } from './cosecha-resumen.component';

interface Ref {
  id: number;
  nombre: string;
}

/**
 * Una fila de la grilla de sacos. `libras` vacio = todavia sin pesar.
 * `moduloId` solo se usa cuando la persona trabajo varios modulos; con uno
 * solo, todos los sacos lo heredan (ver `moduloDeSaco`).
 */
interface Saco {
  numero: number;
  libras: number | null;
  moduloId: number | null;
}

export interface OpcionModulo {
  id: number;
  nombre: string;
}

/**
 * Una asignacion elegida, con lo que la cosecha aporta: los sacos y los
 * modulos que trabajo esa persona (Kevin, 2026-09-28: estadistica de cosecha
 * por modulo). `modulos` es un subconjunto de los modulos del AM.
 */
interface CierreCosecha {
  asignacion: AsignacionAmLocal;
  modulos: number[];
  sacos: Saco[];
  observaciones: string;
}

type DatosBorrador = Pick<CierreCosecha, 'modulos' | 'sacos' | 'observaciones'>;

/** Una tarea AM de cosecha con las personas que le faltan cerrar. */
export interface GrupoTareaCosecha {
  clave: string;
  asignaciones: AsignacionAmLocal[];
  lote: string;
  modulos: string;
  subtarea: string;
  soloLocal: boolean;
  /** Hora a la que se abrio el AM, HH:MM. Null cuando no se sabe. */
  horaApertura: string | null;
}

/**
 * Cosecha de Cacao — el CIERRE de una tarea AM, con el detalle de sacos.
 *
 * Decision de Kevin (2026-09-03): **cosecha funciona como el PM**. Todas las
 * tareas viven en el AM; esta pantalla no crea ninguna y **no vuelve a elegir
 * trabajador**: elige una tarea AM de cosecha abierta --que ya trae lote,
 * modulos, subtarea y personal-- y le carga los sacos de cada persona.
 *
 * **La suma de las libras es el avance de la tarea.** El servidor escribe
 * `reg_am.cantidad` con ese total. No es una interpretacion: sobre 14.466
 * pares (PM de cosecha, fila de z_cosecha_cacao) del mismo dia, trabajador y
 * subtarea, 13.835 tienen `cantidad = total_peso` (95,6 %) y ninguno coincide
 * con el conteo de sacos. La unidad de esas subtareas es Libra, no Saco.
 *
 * El PM, del otro lado, ya no muestra estas tareas.
 */
@Component({
  selector: 'app-cosecha',
  standalone: true,
  templateUrl: './cosecha.page.html',
  styleUrls: ['./cosecha.page.scss'],
  imports: [
    BarraPasosComponent,
    CosechaResumenComponent,
    SelectorComponent,
    RetroactivoComponent,
    SwipePasosDirective,
    IonBackButton,
    IonButton,
    IonButtons,
    IonChip,
    IonContent,
    IonDatetime,
    IonDatetimeButton,
    IonFooter,
    IonHeader,
    IonIcon,
    IonInput,
    IonItem,
    IonLabel,
    IonList,
    IonModal,
    IonNote,
    IonSegment,
    IonSegmentButton,
    IonSpinner,
    IonTitle,
    IonToolbar,
  ],
})
export class CosechaPage implements OnInit, OnDestroy {
  private readonly catalogo = inject(CatalogQueryService);
  private readonly fechas = inject(FechaService);
  private readonly bootstrap = inject(BootstrapService);
  private readonly asignaciones = inject(AsignacionesService);
  private readonly cola = inject(SyncQueueService);
  private readonly clock = inject(ClockService);
  private readonly api = inject(ApiService);
  private readonly config = inject(AppConfigService);
  private readonly toast = inject(ToastController);
  private readonly router = inject(Router);
  private readonly ruta = inject(ActivatedRoute);
  private readonly borradores = inject(BorradorCierreService);

  // --- Borradores (2026-12-02): lo escrito sobrevive a que Android mate la app ---
  private readonly autoguardado = new Autoguardado();
  /** Claves (am_guid|persona) con borrador guardado en el equipo. */
  readonly conBorrador = signal<Set<string>>(new Set());
  /** Borradores de esta fecha que no entran en la lista: otra finca o tarea ya cerrada. */
  readonly huerfanos = signal<BorradorCierre<DatosBorrador>[]>([]);
  readonly otrosDias = signal<DiaConBorrador[]>([]);
  /** Despues de Guardar no se vuelve a escribir: lo elegido ya esta en la cola. */
  private cerrado = false;

  readonly vista = signal<'registro' | 'resumen'>('registro');
  private readonly resumen = viewChild(CosechaResumenComponent);

  // --- Encabezado ---
  readonly fecha = signal('');
  readonly horaCierre = signal('');
  readonly finca = signal<Ref | null>(null);
  readonly responsable = signal<Ref | null>(null);

  // --- Asignaciones ---
  readonly disponibles = signal<AsignacionAmLocal[]>([]);
  /** Las filas tal como se ofrecieron en la ventana de personas abierta. */
  private personasAbiertas: AsignacionAmLocal[] = [];
  readonly elegidas = signal<CierreCosecha[]>([]);

  /**
   * Registros RECHAZADOS que esta pantalla vino a corregir (query `corregir`).
   * Mismo mecanismo que el PM: se conserva el guid para reenviar sin duplicar.
   */
  private readonly corrigiendo = signal<RegistroColaVista[]>([]);
  readonly motivosCorreccion = computed(() => [
    ...new Set(this.corrigiendo().map((r) => r.motivoRechazo ?? 'Rechazado por el servidor')),
  ]);
  readonly enCorreccion = computed(() => this.corrigiendo().length > 0);
  private avisoCorreccionDado = false;
  readonly cargandoLista = signal(false);
  readonly listaDesdeServidor = signal(false);
  readonly errorLista = signal<string | null>(null);

  readonly paso = signal(0);
  readonly guardando = signal(false);

  readonly totalPasos = computed(() => this.elegidas().length + 2);
  readonly indiceRevision = computed(() => this.totalPasos() - 1);
  readonly indiceCierre = computed(() => this.paso() - 1);
  readonly etiquetaPaso = computed(() => {
    const p = this.paso();
    if (p === 0) return 'Tareas de cosecha';
    if (p === this.indiceRevision()) return 'Revisar y enviar';
    return `Sacos ${p}`;
  });

  // --- Selector ---
  readonly selectorAbierto = signal(false);
  readonly selectorTitulo = signal('');
  readonly selectorOpciones = signal<OpcionCatalogo[]>([]);
  readonly selectorSeleccion = signal<number[]>([]);
  readonly selectorVacio = signal('No hay opciones para elegir.');
  readonly selectorBuscador = signal<boolean | null>(null);
  readonly selectorMultiple = signal(false);
  private readonly grupoActivo = signal<string | null>(null);
  private cierreActivo = -1;
  /** id -> nombre de los modulos de las tareas en lista. */
  private readonly nombresModulo = signal<Map<number, string>>(new Map());
  readonly alturaSelector = computed(() => {
    const opciones = this.selectorOpciones();
    const n = Math.min(opciones.length, 12);
    const conDetalle = opciones.some((o) => !!o.detalle);
    const buscador = this.selectorBuscador() ?? opciones.length > 10;
    return `${56 + (buscador ? 60 : 0) + (this.selectorMultiple() ? 44 : 0) +
      Math.max(n, 1) * (conDetalle ? 66 : 49) + 6}px`;
  });
  private destino: 'finca' | 'responsable' | 'personas' | 'modulos' | null = null;

  private fincas: OpcionCatalogo[] = [];

  // Modo libre (Kevin, 2026-09-14). Antes la ventana de 7 dias era un limite
  // duro del calendario y no habia como pesar una cosecha mas vieja.
  readonly retroactivo = signal(false);
  readonly justificacion = signal('');
  readonly retroJustificado = computed(() =>
    justificacionCompleta(this.retroactivo(), this.justificacion()),
  );
  readonly limites = computed(() => this.fechas.limites('cosecha', this.retroactivo()));
  readonly evaluacion = computed(() =>
    this.fecha() && this.horaCierre()
      ? this.fechas.evaluar('cosecha', `${this.fecha()}T${this.horaCierre()}:00`)
      : null,
  );
  readonly sinHoraVerificada = computed(() => this.clock.offsetSeconds() === null);

  // --- Totales ---

  totalSacos(i: number): number {
    return (this.elegidas()[i]?.sacos ?? []).filter((s) => (s.libras ?? 0) > 0).length;
  }

  totalPeso(i: number): number {
    const suma = (this.elegidas()[i]?.sacos ?? []).reduce((a, s) => a + (s.libras ?? 0), 0);
    return Math.round(suma * 100) / 100;
  }

  readonly totalSacosGeneral = computed(() =>
    this.elegidas().reduce((a, c) => a + c.sacos.filter((s) => (s.libras ?? 0) > 0).length, 0),
  );

  readonly totalPesoGeneral = computed(() => {
    const suma = this.elegidas().reduce(
      (a, c) => a + c.sacos.reduce((b, s) => b + (s.libras ?? 0), 0),
      0,
    );
    return Math.round(suma * 100) / 100;
  });

  // --- Validacion ---

  readonly problemasEncabezado = computed(() => {
    const p: string[] = [];
    if (!this.fecha()) p.push('Falta la fecha de cosecha.');
    if (!this.finca()) p.push('Falta la finca.');
    if (!this.responsable()) p.push('Falta el responsable que cierra las tareas.');
    if (!this.horaCierre()) p.push('Falta la hora de cierre.');
    if (this.elegidas().length === 0) {
      p.push('Elige al menos una persona de una tarea de cosecha.');
    }
    p.push(...problemasRetroactivo(this.evaluacion(), this.retroactivo(), this.justificacion()));
    return p;
  });

  problemasCierre(i: number): string[] {
    const c = this.elegidas()[i];
    if (!c) return [];
    const p: string[] = [];
    if (this.opcionesModulo(c).length > 1 && c.modulos.length === 0) {
      p.push('Elige el o los módulos que trabajó.');
    }
    if (c.modulos.length > 1) {
      const sin = c.sacos
        .filter((s) => (s.libras ?? 0) > 0 && this.moduloDeSaco(c, s) === null)
        .map((s) => s.numero);
      if (sin.length > 0) {
        p.push(`Falta el módulo del saco ${sin.join(', ')}.`);
      }
    }
    if (c.sacos.filter((s) => (s.libras ?? 0) > 0).length === 0) {
      p.push('Sin sacos pesados no hay cosecha: carga al menos uno.');
    }
    if (c.sacos.some((s) => s.libras !== null && s.libras <= 0)) {
      p.push('Hay sacos en 0: bórralos o ponles el peso.');
    }
    return p;
  }

  readonly problemas = computed(() => {
    const p = [...this.problemasEncabezado()];
    this.elegidas().forEach((c, i) => {
      for (const x of this.problemasCierre(i)) {
        p.push(`${c.asignacion.trabajador}: ${x}`);
      }
    });
    return p;
  });

  readonly puedeGuardar = computed(() => this.problemas().length === 0 && !this.guardando());

  constructor() {
    addIcons({
      addOutline,
      cloudOfflineOutline,
      cloudUploadOutline,
      personOutline,
      refreshOutline,
      removeOutline,
    });
    effect(() => {
      const fecha = this.fecha();
      const elegidas = this.elegidas();
      const cabecera = this.cabeceraBorrador();
      if (!fecha || elegidas.length === 0 || this.enCorreccion()) return;
      untracked(() =>
        this.autoguardado.programar(async () => {
          if (this.cerrado) return;
          await this.borradores.guardar<DatosBorrador>(
            'cosecha',
            fecha,
            cabecera,
            elegidas.map((c) => ({
              asignacion: c.asignacion,
              datos: { modulos: c.modulos, sacos: c.sacos, observaciones: c.observaciones },
            })),
          );
          const ya = new Set(this.conBorrador());
          for (const c of elegidas) ya.add(this.clave(c.asignacion));
          this.conBorrador.set(ya);
        }),
      );
    });
  }

  private readonly cabeceraBorrador = computed<CabeceraBorrador>(() => ({
    horaCierre: this.horaCierre(),
    fincaId: this.finca()?.id ?? null,
    fincaNombre: this.finca()?.nombre ?? null,
    responsableId: this.responsable()?.id ?? null,
    responsableNombre: this.responsable()?.nombre ?? null,
    retroactivo: this.retroactivo(),
    justificacion: this.justificacion(),
  }));

  async ngOnDestroy(): Promise<void> {
    await this.autoguardado.cerrar();
  }

  async ngOnInit(): Promise<void> {
    await this.config.cargar();
    await this.bootstrap.cargar();
    const ahora = this.fechas.ahoraLocal();
    this.fecha.set(ahora.slice(0, 10));
    this.horaCierre.set(ahora.slice(11, 16));
    await this.prepararCorreccion();
    this.fincas = await this.catalogo.fincas();
    // Corrigiendo no se aplica la finca por defecto: la lista tiene que venir
    // sin filtrar para que la tarea del rechazado aparezca igual.
    const porDefecto = this.config.defaultFincaId();
    const f =
      (porDefecto !== null ? this.fincas.find((x) => x.id === porDefecto) : undefined) ??
      (this.fincas.length === 1 ? this.fincas[0] : undefined);
    if (f && !this.enCorreccion()) {
      this.finca.set({ id: f.id, nombre: f.nombre });
    }
    await this.cargarLista();
  }

  /**
   * Levanta los rechazados que llegan en la URL y deja la pantalla con su
   * fecha y su hora de cierre. Tambien borra el cierre del espejo local: la
   * cosecha rechazada no cerro nada, pero `pm_cierre_local` la daba por
   * cerrada y la tarea no volvia a la lista sin servidor.
   */
  private async prepararCorreccion(): Promise<void> {
    const param = this.ruta.snapshot.queryParamMap.get('corregir');
    if (!param) {
      return;
    }
    const regs: RegistroColaVista[] = [];
    for (const guid of param.split(',').filter(Boolean)) {
      const r = await this.cola.porGuid(guid);
      if (r && r.tipo === 'cosecha' && r.estado === 'RECHAZADO') {
        regs.push(r);
        await this.asignaciones.olvidarPm(guid);
      }
    }
    if (regs.length === 0) {
      await this.aviso('Ese registro ya no está rechazado: se abre un pesaje nuevo.');
      return;
    }
    this.corrigiendo.set(regs);
    const cierre = String(regs[0].payload['hora_cierre'] ?? '');
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(cierre)) {
      this.fecha.set(cierre.slice(0, 10));
      this.horaCierre.set(cierre.slice(11, 16));
    }
  }

  /**
   * Deja elegidas las personas del rechazado con SUS SACOS ya cargados: lo que
   * se corrige casi siempre es la hora, no el pesaje, y volver a teclear
   * veinte sacos seria peor que el rechazo.
   */
  private async aplicarCorreccion(): Promise<void> {
    const regs = this.corrigiendo();
    if (regs.length === 0 || this.elegidas().length > 0) {
      return;
    }
    const cierres: CierreCosecha[] = [];
    for (const r of regs) {
      const a = this.disponibles().find(
        (x) =>
          x.amGuid === String(r.payload['am_guid'] ?? '') &&
          x.personalId === Number(r.payload['trabajador_id'] ?? 0),
      );
      if (!a) {
        continue;
      }
      const crudos = Array.isArray(r.payload['sacos'])
        ? (r.payload['sacos'] as Record<string, unknown>[])
        : [];
      const validos = new Set(a.moduloIds ?? []);
      const sacos: Saco[] = crudos.map((s, k) => {
        const m = Number(s['modulo_id'] ?? 0);
        return {
          numero: k + 1,
          libras: Number(s['libras'] ?? 0) || null,
          moduloId: validos.has(m) ? m : null,
        };
      });
      const usados = [...new Set(sacos.map((s) => s.moduloId).filter((m): m is number => m !== null))];
      cierres.push({
        asignacion: a,
        modulos: this.modulosIniciales(a, usados),
        sacos: sacos.length > 0 ? sacos : [{ numero: 1, libras: null, moduloId: null }],
        observaciones: String(r.payload['observaciones'] ?? ''),
      });
    }
    if (cierres.length > 0) {
      this.elegidas.set(cierres);
      await this.encabezadoDeCorreccion(cierres[0], regs[0]);
      this.irA(Math.min(this.paso(), this.totalPasos() - 1));
      return;
    }
    if (!this.avisoCorreccionDado) {
      this.avisoCorreccionDado = true;
      await this.aviso(
        'La tarea de la mañana de ese registro no está en esta lista: revisa la finca y la fecha.',
      );
    }
  }

  /** Finca y supervisor del rechazado, para no aterrizar con el encabezado vacio. */
  private async encabezadoDeCorreccion(
    c: CierreCosecha,
    reg: RegistroColaVista,
  ): Promise<void> {
    const fincaId = reg.meta?.fincaId ?? c.asignacion.fincaId;
    if (!this.finca() && fincaId != null) {
      const f = this.fincas.find((x) => x.id === fincaId);
      if (f) {
        this.finca.set({ id: f.id, nombre: f.nombre });
      }
    }
    if (!this.responsable()) {
      const id = Number(reg.payload['responsable_id'] ?? 0);
      const r = (await this.catalogo.responsables(this.finca()?.id ?? null)).find(
        (x) => x.id === id,
      );
      if (r) {
        this.responsable.set({ id: r.id, nombre: r.nombre });
      }
    }
  }

  // ------------------------------------------------------------------
  // Lista de tareas AM de cosecha abiertas
  // ------------------------------------------------------------------

  async cargarLista(): Promise<void> {
    this.cargandoLista.set(true);
    this.errorLista.set(null);
    const fecha = this.fecha();
    const fincaId = this.finca()?.id ?? null;

    // El espejo local cubre los AM de este equipo que todavia no llegaron al
    // servidor; hay que filtrarlo aca porque no pasa por /v4/am_abiertos.
    const sePesan = await this.catalogo.subtareasQueSePesan();
    let locales = (await this.asignaciones.abiertasLocales(fecha)).filter((a) =>
      sePesan.has(a.subtareaId),
    );
    let delServidor: AsignacionAmLocal[] = [];

    if (this.config.baseUrl()) {
      try {
        const r = await this.api.amAbiertos(fecha, fincaId, 'cosecha');
        delServidor = r.asignaciones.map((a) => ({
          amGuid: a.am_guid,
          capturaGuid: a.captura_guid ?? null,
          amPersonalId: a.am_personal_id,
          personalId: a.personal_id,
          trabajador: a.trabajador,
          fechaProceso: a.fecha_proceso,
          loteId: a.lote_id,
          lote: nombreLote(a.lote),
          subtareaId: a.subtarea_id,
          subtarea: a.subtarea,
          modulos: a.modulos ?? '',
          moduloIds: String(a.modulo_ids ?? '')
            .split(',')
            .map((x) => Number(x))
            .filter((x) => x > 0),
          unidadLabor: a.unidad_labor,
          horaApertura: this.fechas.horaDeFechaProceso(a.fecha_proceso),
          fincaId: a.finca_id,
          origen: 'servidor' as const,
        }));
        this.listaDesdeServidor.set(true);
        locales = this.asignaciones.soloSinConfirmar(locales);
      } catch {
        this.listaDesdeServidor.set(false);
        this.errorLista.set(
          'Sin respuesta del servidor: se muestran solo las tareas cargadas en este equipo.',
        );
      }
    } else {
      this.listaDesdeServidor.set(false);
    }

    const mapa = new Map<string, AsignacionAmLocal>();
    for (const a of [...locales, ...delServidor]) {
      mapa.set(`${a.amGuid}|${a.personalId}`, a);
    }
    const recuperables = await this.borradoresDeLaLista(fecha, fincaId, mapa);
    const lista = [...mapa.values()].sort(
      (a, b) =>
        a.lote.localeCompare(b.lote) ||
        a.subtarea.localeCompare(b.subtarea) ||
        a.fechaProceso.localeCompare(b.fechaProceso) ||
        a.trabajador.localeCompare(b.trabajador) ||
        a.amGuid.localeCompare(b.amGuid),
    );
    const ids = [...new Set(lista.flatMap((a) => a.moduloIds ?? []))];
    this.nombresModulo.set(await this.catalogo.nombresModulo(ids));
    this.disponibles.set(lista);

    const vivas = new Set(lista.map((a) => `${a.amGuid}|${a.personalId}`));
    this.elegidas.set(this.elegidas().filter((c) => vivas.has(this.clave(c.asignacion))));
    await this.restaurarBorradores(recuperables, mapa);
    this.cargandoLista.set(false);
    await this.aplicarCorreccion();
  }

  /**
   * Los borradores de esta fecha y finca. Sin servidor, la tarea de un borrador
   * se agrega a la lista aunque no venga en ella: es justo el caso de la app
   * cerrada a mitad de un pesaje en el campo. Con servidor, si no viene es que
   * ya se cerro (o es de otra finca) y queda aparte para descartarla.
   */
  private async borradoresDeLaLista(
    fecha: string,
    fincaId: number | null,
    mapa: Map<string, AsignacionAmLocal>,
  ): Promise<BorradorCierre<DatosBorrador>[]> {
    this.otrosDias.set((await this.borradores.dias('cosecha')).filter((d) => d.fecha !== fecha));
    if (this.enCorreccion()) {
      this.huerfanos.set([]);
      return [];
    }
    const todos = await this.borradores.deFecha<DatosBorrador>('cosecha', fecha);
    const recuperables: BorradorCierre<DatosBorrador>[] = [];
    const huerfanos: BorradorCierre<DatosBorrador>[] = [];
    for (const b of todos) {
      const k = `${b.amGuid}|${b.personalId}`;
      const otraFinca =
        fincaId !== null && b.cabecera.fincaId !== null && b.cabecera.fincaId !== fincaId;
      if (!otraFinca && mapa.has(k)) {
        recuperables.push(b);
      } else if (!otraFinca && !this.listaDesdeServidor()) {
        mapa.set(k, b.asignacion);
        recuperables.push(b);
      } else {
        huerfanos.push(b);
      }
    }
    this.huerfanos.set(huerfanos);
    this.conBorrador.set(new Set(todos.map((b) => `${b.amGuid}|${b.personalId}`)));
    return recuperables;
  }

  private async restaurarBorradores(
    recuperables: BorradorCierre<DatosBorrador>[],
    mapa: Map<string, AsignacionAmLocal>,
  ): Promise<void> {
    const ya = new Set(this.elegidas().map((c) => this.clave(c.asignacion)));
    const nuevas: CierreCosecha[] = recuperables
      .filter((b) => !ya.has(`${b.amGuid}|${b.personalId}`))
      .map((b) => ({
        asignacion: mapa.get(`${b.amGuid}|${b.personalId}`) ?? b.asignacion,
        modulos: b.datos.modulos ?? [],
        sacos:
          b.datos.sacos?.length > 0 ? b.datos.sacos : [{ numero: 1, libras: null, moduloId: null }],
        observaciones: b.datos.observaciones ?? '',
      }));
    if (nuevas.length === 0) return;
    // En el orden de la lista: los borradores se guardan juntos y su fecha empata.
    const orden = new Map(this.disponibles().map((x, i) => [this.clave(x), i] as const));
    nuevas.sort(
      (x, y) =>
        (orden.get(this.clave(x.asignacion)) ?? 1e9) - (orden.get(this.clave(y.asignacion)) ?? 1e9),
    );
    const vacia = ya.size === 0;
    this.elegidas.set([...this.elegidas(), ...nuevas]);
    if (vacia) {
      const cab = recuperables[recuperables.length - 1].cabecera;
      if (cab.horaCierre) this.horaCierre.set(cab.horaCierre);
      if (!this.responsable() && cab.responsableId !== null) {
        this.responsable.set({ id: cab.responsableId, nombre: cab.responsableNombre ?? '' });
      }
      if (!this.finca() && cab.fincaId !== null) {
        this.finca.set({ id: cab.fincaId, nombre: cab.fincaNombre ?? '' });
      }
      this.retroactivo.set(cab.retroactivo);
      this.justificacion.set(cab.justificacion);
    }
    await this.aviso(
      `Se recuperó lo que habías escrito: ${nuevas.length} persona(s) con cosecha en curso.`,
    );
  }

  /** "En curso · 3 personas · 7 sacos" en la tarjeta de la tarea. */
  enCurso(g: GrupoTareaCosecha): string | null {
    const guardadas = this.conBorrador();
    const cierres = this.elegidas().filter(
      (c) => this.claveGrupo(c.asignacion) === g.clave && guardadas.has(this.clave(c.asignacion)),
    );
    if (cierres.length === 0) return null;
    const sacos = cierres.reduce(
      (a, c) => a + c.sacos.filter((s) => (s.libras ?? 0) > 0).length,
      0,
    );
    const personas = cierres.length === 1 ? '1 persona' : `${cierres.length} personas`;
    return `En curso · ${personas} · ${sacos} ${sacos === 1 ? 'saco' : 'sacos'}`;
  }

  async irADia(fecha: string): Promise<void> {
    await this.autoguardado.ya();
    this.fecha.set(fecha);
    this.elegidas.set([]);
    this.irA(0);
    await this.cargarLista();
  }

  async descartarHuerfano(b: BorradorCierre<DatosBorrador>): Promise<void> {
    await this.borradores.descartar('cosecha', [b]);
    this.huerfanos.set(this.huerfanos().filter((x) => x !== b));
    const ya = new Set(this.conBorrador());
    ya.delete(`${b.amGuid}|${b.personalId}`);
    this.conBorrador.set(ya);
  }

  clave(a: AsignacionAmLocal): string {
    return `${a.amGuid}|${a.personalId}`;
  }

  /** La identidad de la TAREA: el trabajo, no el formulario. Igual que el PM. */
  claveGrupo(a: AsignacionAmLocal): string {
    return `${a.loteId}|${a.subtareaId}|${a.modulos}`;
  }

  readonly grupos = computed<GrupoTareaCosecha[]>(() => {
    const porGrupo = new Map<string, AsignacionAmLocal[]>();
    for (const a of this.disponibles()) {
      const k = this.claveGrupo(a);
      const ya = porGrupo.get(k);
      if (ya) {
        ya.push(a);
      } else {
        porGrupo.set(k, [a]);
      }
    }
    return [...porGrupo.entries()].map(([clave, asignaciones]) => ({
      clave,
      asignaciones,
      lote: asignaciones[0].lote,
      modulos: asignaciones[0].modulos,
      subtarea: asignaciones[0].subtarea,
      soloLocal: asignaciones.every((a) => a.origen === 'local'),
      horaApertura: asignaciones.find((a) => a.horaApertura)?.horaApertura ?? null,
    }));
  });

  elegidasDe(g: GrupoTareaCosecha): AsignacionAmLocal[] {
    const vivas = new Set(this.elegidas().map((c) => this.clave(c.asignacion)));
    return g.asignaciones.filter((a) => vivas.has(this.clave(a)));
  }

  resumenPersonas(g: GrupoTareaCosecha): string {
    const e = this.elegidasDe(g);
    if (e.length === 0) {
      const n = g.asignaciones.length;
      return n === 1 ? '1 persona por cerrar' : `${n} personas por cerrar`;
    }
    if (e.length <= 2) {
      return e.map((a) => a.trabajador).join(', ');
    }
    return `${e[0].trabajador} y ${e.length - 1} mas`;
  }

  abrirPersonas(g: GrupoTareaCosecha): void {
    this.destino = 'personas';
    this.grupoActivo.set(g.clave);
    this.selectorTitulo.set(g.subtarea);
    this.selectorMultiple.set(true);
    this.selectorOpciones.set(opcionesDePersonas(g.asignaciones));
    // Seleccion por POSICION, no por persona: ver opcionesDePersonas().
    this.personasAbiertas = [...g.asignaciones];
    const elegidas = new Set(this.elegidasDe(g).map((a) => this.clave(a)));
    this.selectorSeleccion.set(
      g.asignaciones.flatMap((a, i) => (elegidas.has(this.clave(a)) ? [i] : [])),
    );
    this.selectorVacio.set('Esta tarea no tiene personas por cerrar.');
    this.selectorBuscador.set(null);
    this.selectorAbierto.set(true);
  }

  /** Lo ya elegido CONSERVA sus sacos: reconstruirlo borraria lo pesado. */
  private aplicarPersonas(g: GrupoTareaCosecha, ids: number[]): void {
    // `ids` son posiciones en la lista con la que se abrio la ventana.
    const quedan = new Set(
      ids
        .map((i) => this.personasAbiertas[i])
        .filter((a): a is AsignacionAmLocal => a !== undefined)
        .map((a) => this.clave(a)),
    );
    const delGrupo = new Set(g.asignaciones.map((a) => this.clave(a)));
    const previas = new Map(
      this.elegidas()
        .filter((c) => delGrupo.has(this.clave(c.asignacion)))
        .map((c) => [this.clave(c.asignacion), c] as const),
    );
    const otras = this.elegidas().filter((c) => !delGrupo.has(this.clave(c.asignacion)));
    const nuevas = g.asignaciones
      .filter((a) => quedan.has(this.clave(a)))
      .map(
        (a) =>
          previas.get(this.clave(a)) ?? {
            asignacion: a,
            modulos: this.modulosIniciales(a, []),
            sacos: [{ numero: 1, libras: null, moduloId: null }],
            observaciones: '',
          },
      );
    this.elegidas.set([...otras, ...nuevas]);
    this.irA(Math.min(this.paso(), this.totalPasos() - 1));
    // Quitar a una persona del formulario es descartar lo que se le escribio.
    const quitadas = [...previas.values()]
      .filter((c) => !quedan.has(this.clave(c.asignacion)))
      .map((c) => c.asignacion);
    if (quitadas.length > 0) {
      void this.borradores.descartar('cosecha', quitadas);
      const ya = new Set(this.conBorrador());
      for (const a of quitadas) ya.delete(this.clave(a));
      this.conBorrador.set(ya);
    }
  }

  // ------------------------------------------------------------------
  // Sacos
  // ------------------------------------------------------------------

  agregarSaco(i: number): void {
    this.actualizar(i, (c) => ({
      ...c,
      sacos: [
        ...c.sacos,
        { numero: c.sacos.length + 1, libras: null, moduloId: this.moduloSiguiente(c) },
      ],
    }));
  }

  // ------------------------------------------------------------------
  // Modulos por persona y por saco
  // ------------------------------------------------------------------

  /** Los modulos de la tarea AM, con nombre. Solo esos se ofrecen. */
  opcionesModulo(c: CierreCosecha): OpcionModulo[] {
    const nombres = this.nombresModulo();
    return (c.asignacion.moduloIds ?? [])
      .map((id) => ({ id, nombre: nombres.get(id) ?? String(id) }))
      .sort((a, b) => a.nombre.localeCompare(b.nombre, undefined, { numeric: true }));
  }

  nombreModulo(id: number | null): string {
    return id === null ? '?' : (this.nombresModulo().get(id) ?? String(id));
  }

  textoModulos(c: CierreCosecha): string {
    return c.modulos.length === 0
      ? 'Sin elegir'
      : this.opcionesModulo(c)
          .filter((o) => c.modulos.includes(o.id))
          .map((o) => o.nombre)
          .join(', ');
  }

  /** Con un solo modulo en el AM no hay nada que elegir: se toma solo. */
  private modulosIniciales(a: AsignacionAmLocal, usados: number[]): number[] {
    const del = a.moduloIds ?? [];
    if (del.length === 1) {
      return [...del];
    }
    return usados.filter((m) => del.includes(m));
  }

  moduloDeSaco(c: CierreCosecha, s: Saco): number | null {
    if (c.modulos.length === 1) {
      return c.modulos[0];
    }
    return s.moduloId !== null && c.modulos.includes(s.moduloId) ? s.moduloId : null;
  }

  /** Un saco nuevo sigue en el modulo del anterior: se pesa por tandas. */
  private moduloSiguiente(c: CierreCosecha): number | null {
    if (c.modulos.length === 1) {
      return c.modulos[0];
    }
    const ultimo = c.sacos.length > 0 ? c.sacos[c.sacos.length - 1] : null;
    return ultimo ? this.moduloDeSaco(c, ultimo) : null;
  }

  /** Toque sobre el chip del saco: pasa al siguiente modulo elegido. */
  rotarModuloSaco(i: number, numero: number): void {
    this.actualizar(i, (c) => {
      const lista = this.opcionesModulo(c)
        .map((o) => o.id)
        .filter((id) => c.modulos.includes(id));
      if (lista.length < 2) {
        return c;
      }
      return {
        ...c,
        sacos: c.sacos.map((s) => {
          if (s.numero !== numero) return s;
          const k = s.moduloId === null ? -1 : lista.indexOf(s.moduloId);
          return { ...s, moduloId: lista[(k + 1) % lista.length] };
        }),
      };
    });
  }

  abrirModulos(i: number): void {
    const c = this.elegidas()[i];
    if (!c) return;
    this.destino = 'modulos';
    this.cierreActivo = i;
    this.selectorTitulo.set(`Módulos de ${c.asignacion.trabajador}`);
    this.selectorMultiple.set(true);
    this.selectorOpciones.set(
      this.opcionesModulo(c).map((o) => ({ id: o.id, nombre: `Módulo ${o.nombre}` })),
    );
    this.selectorSeleccion.set([...c.modulos]);
    this.selectorVacio.set('La tarea de la mañana no tiene módulos.');
    this.selectorBuscador.set(false);
    this.selectorAbierto.set(true);
  }

  /**
   * Al pasar de uno a varios modulos, lo ya pesado se queda en el que tenia;
   * un saco cuyo modulo se quito queda sin modulo hasta que se le asigne.
   */
  private aplicarModulos(i: number, ids: number[]): void {
    this.actualizar(i, (c) => {
      const antes = c.modulos.length === 1 ? c.modulos[0] : null;
      const nuevos = this.opcionesModulo(c)
        .map((o) => o.id)
        .filter((id) => ids.includes(id));
      return {
        ...c,
        modulos: nuevos,
        sacos: c.sacos.map((s) => {
          const m = s.moduloId ?? antes;
          if (nuevos.length === 1) return { ...s, moduloId: nuevos[0] };
          return { ...s, moduloId: m !== null && nuevos.includes(m) ? m : null };
        }),
      };
    });
  }

  /** Libras por modulo de una persona, para la revision. */
  librasPorModulo(i: number): { nombre: string; libras: number }[] {
    const c = this.elegidas()[i];
    if (!c || c.modulos.length === 0) return [];
    const acc = new Map<number, number>();
    for (const s of c.sacos) {
      const m = this.moduloDeSaco(c, s);
      if (m !== null && (s.libras ?? 0) > 0) {
        acc.set(m, (acc.get(m) ?? 0) + (s.libras ?? 0));
      }
    }
    return this.opcionesModulo(c)
      .filter((o) => acc.has(o.id))
      .map((o) => ({ nombre: o.nombre, libras: Math.round((acc.get(o.id) ?? 0) * 100) / 100 }));
  }

  quitarSaco(i: number, numero: number): void {
    // Se renumera: los numeros son la posicion en la grilla, no una identidad.
    // Un hueco (1, 3, 4) confunde al contar en el campo.
    this.actualizar(i, (c) => ({
      ...c,
      sacos: c.sacos.filter((s) => s.numero !== numero).map((s, k) => ({ ...s, numero: k + 1 })),
    }));
  }

  setLibras(i: number, numero: number, valor: string): void {
    const v = valor.trim() === '' ? null : Number(valor.replace(',', '.'));
    this.actualizar(i, (c) => ({
      ...c,
      sacos: c.sacos.map((s) =>
        s.numero === numero
          ? { ...s, libras: v === null || Number.isNaN(v) ? null : Math.round(v * 100) / 100 }
          : s,
      ),
    }));
  }

  /**
   * El selector "cantidad de sacos" de la pantalla vieja, sin el tope de 15.
   * Achicar NUNCA borra un saco que ya tiene peso.
   */
  setCantidadSacos(i: number, valor: string): void {
    const n = Math.max(0, Math.min(200, Math.floor(Number(valor) || 0)));
    this.actualizar(i, (c) => {
      const sacos = [...c.sacos];
      const m = this.moduloSiguiente(c);
      while (sacos.length < n) {
        sacos.push({ numero: sacos.length + 1, libras: null, moduloId: m });
      }
      while (sacos.length > n && (sacos[sacos.length - 1].libras ?? 0) === 0) {
        sacos.pop();
      }
      return { ...c, sacos };
    });
  }

  setObservaciones(i: number, texto: string): void {
    this.actualizar(i, (c) => ({ ...c, observaciones: texto }));
  }

  private actualizar(i: number, cambio: (c: CierreCosecha) => CierreCosecha): void {
    this.elegidas.set(this.elegidas().map((c, k) => (k === i ? cambio(c) : c)));
  }

  // ------------------------------------------------------------------
  // Navegacion y encabezado
  // ------------------------------------------------------------------

  irA(i: number): void {
    this.paso.set(Math.max(0, Math.min(i, this.totalPasos() - 1)));
  }
  async refrescar(): Promise<void> {
    if (this.vista() === 'resumen') {
      await this.resumen()?.cargar();
    } else {
      await this.cargarLista();
    }
  }
  siguiente(): void {
    if (this.vista() !== 'registro') return;
    this.irA(this.paso() + 1);
  }
  anterior(): void {
    if (this.vista() !== 'registro') return;
    this.irA(this.paso() - 1);
  }

  async setFecha(valor: string | string[] | null | undefined): Promise<void> {
    if (typeof valor === 'string' && valor && valor.slice(0, 10) !== this.fecha()) {
      await this.autoguardado.ya();
      this.fecha.set(valor.slice(0, 10));
      this.elegidas.set([]);
      await this.cargarLista();
    }
  }

  setHoraCierre(valor: string | string[] | null | undefined): void {
    if (typeof valor === 'string' && valor) {
      this.horaCierre.set(valor.length > 5 ? valor.slice(11, 16) : valor.slice(0, 5));
    }
  }

  abrirFinca(): void {
    this.destino = 'finca';
    this.selectorTitulo.set('Finca');
    this.selectorOpciones.set(this.fincas);
    this.selectorSeleccion.set(this.finca() ? [this.finca()!.id] : []);
    this.selectorVacio.set('Descarga los maestros.');
    this.selectorBuscador.set(null);
    this.selectorAbierto.set(true);
  }

  /** El mismo filtro de rol 8 que el PM; aquí se llama Supervisor. */
  async abrirResponsable(): Promise<void> {
    const f = this.finca();
    this.destino = 'responsable';
    this.selectorTitulo.set('Supervisor');
    this.selectorOpciones.set(await this.catalogo.responsables(f ? f.id : null));
    this.selectorSeleccion.set(this.responsable() ? [this.responsable()!.id] : []);
    this.selectorVacio.set('Descarga los maestros: no hay supervisores en este equipo.');
    this.selectorBuscador.set(false);
    this.selectorAbierto.set(true);
  }

  onCambio(ids: number[]): void {
    if (this.destino === 'modulos') {
      this.aplicarModulos(this.cierreActivo, ids);
      return;
    }
    if (this.destino !== 'personas') {
      return;
    }
    const grupo = this.grupos().find((g) => g.clave === this.grupoActivo());
    if (grupo) {
      this.aplicarPersonas(grupo, ids);
    }
  }

  cerrarSelector(): void {
    this.selectorAbierto.set(false);
    this.destino = null;
    this.selectorMultiple.set(false);
    this.grupoActivo.set(null);
  }

  async onSeleccion(ids: number[]): Promise<void> {
    const d = this.destino;
    const o = this.selectorOpciones().find((x) => x.id === ids[0]);
    const ref: Ref | null = o ? { id: o.id, nombre: o.nombre } : null;
    this.cerrarSelector();
    if (d === 'finca') {
      const antes = this.finca()?.id;
      await this.autoguardado.ya();
      this.finca.set(ref);
      if (antes !== undefined && antes !== ref?.id) {
        this.elegidas.set([]);
      }
      await this.validarResponsable();
      await this.cargarLista();
    } else if (d === 'responsable') {
      this.responsable.set(ref);
    }
  }

  private async validarResponsable(): Promise<void> {
    const r = this.responsable();
    if (!r) {
      return;
    }
    const validos = await this.catalogo.responsables(this.finca()?.id ?? null);
    if (!validos.some((v) => v.id === r.id)) {
      this.responsable.set(null);
      await this.aviso(`${r.nombre} no es supervisor de esa finca; Elige otro.`);
    }
  }

  // ------------------------------------------------------------------
  // Guardar
  // ------------------------------------------------------------------

  async guardar(): Promise<void> {
    if (!this.puedeGuardar()) {
      this.irA(this.indiceRevision());
      return;
    }
    this.guardando.set(true);
    this.cerrado = true;
    this.autoguardado.cancelar();
    const guids: string[] = [];
    let corregidos = 0;
    try {
      for (const c of this.elegidas()) {
        const a = c.asignacion;
        const sacos = c.sacos
          .filter((s) => (s.libras ?? 0) > 0)
          .map((s, k) => {
            const m = this.moduloDeSaco(c, s);
            return m === null
              ? { numero: k + 1, libras: s.libras as number }
              : { numero: k + 1, libras: s.libras as number, modulo_id: m };
          });
        const totalPeso = Math.round(sacos.reduce((x, s) => x + s.libras, 0) * 100) / 100;
        // Minimo a proposito: finca, lote, modulos, subtarea, trabajador y
        // fecha los deriva el servidor del AM. Lo unico que aporta la cosecha
        // son los sacos -- y su suma pasa a ser el avance de la tarea.
        const payload = {
          am_guid: a.amGuid,
          trabajador_id: a.personalId,
          responsable_id: this.responsable()!.id,
          hora_cierre: this.fechas.conOffset(`${this.fecha()}T${this.horaCierre()}:00`),
          sacos,
          total_sacos: sacos.length,
          total_peso: totalPeso,
          observaciones: c.observaciones.trim(),
          justificacion_retro: justificacionParaEnviar(
            this.retroactivo(),
            this.justificacion(),
          ),
        };
        const meta = {
          loteId: a.loteId,
          lote: a.lote,
          subtareaId: a.subtareaId,
          subtarea: a.subtarea,
          modulos: a.modulos,
          trabajador: a.trabajador,
          fincaId: this.finca()?.id ?? null,
        };
        // Si esta persona viene de un rechazado, el payload corregido vuelve a
        // la cola con el MISMO guid: el servidor no lo aplico, asi que ese guid
        // sigue libre y la proteccion contra duplicados se mantiene.
        const rechazado = this.corrigiendo().find(
          (r) =>
            String(r.payload['am_guid'] ?? '') === a.amGuid &&
            Number(r.payload['trabajador_id'] ?? 0) === a.personalId,
        );
        let guid: string;
        if (rechazado) {
          const res = await this.cola.corregirRechazado(rechazado.guid, payload, meta);
          if ('error' in res) {
            await this.aviso(res.error);
            continue;
          }
          guid = rechazado.guid;
          corregidos += 1;
        } else {
          guid = await this.cola.enqueue('cosecha', payload, meta);
        }
        await this.borradores.descartar('cosecha', [a]);
        guids.push(guid);
        // El mismo espejo local que el PM: una tarea cerrada no vuelve a la
        // lista aunque el envio siga pendiente.
        await this.asignaciones.registrarPm(
          guid,
          a.personalId,
          this.fecha(),
          a.loteId,
          a.subtareaId,
        );
      }
    } finally {
      this.guardando.set(false);
    }

    if (corregidos > 0) {
      await this.cola.flush('correccion de rechazado', true);
      await this.aviso(
        `${corregidos} registro(s) corregido(s) y reenviado(s). Mira Registros para ver si entró.`,
      );
      await this.router.navigateByUrl('/registros?vista=enviados');
      return;
    }
    await this.aviso(
      `${guids.length} tarea(s) cerrada(s) con ${this.totalSacosGeneral()} saco(s) ` +
        `y ${this.totalPesoGeneral()} lb. Se envían solas cuando haya red.`,
    );
    await this.router.navigateByUrl('/menu');
  }

  private async aviso(mensaje: string): Promise<void> {
    const t = await this.toast.create({ message: mensaje, duration: 3500, position: 'bottom' });
    await t.present();
  }
}
