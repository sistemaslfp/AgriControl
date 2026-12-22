/**
 * Servidor V4 simulado para las pruebas e2e. Escucha en :8098.
 *
 * Existe para forzar escenarios que un servidor real no produce a pedido:
 * el portal cautivo que devuelve 200 con HTML, respuestas parciales donde
 * faltan guids, rechazos, y catálogos que revientan a mitad de escritura.
 *
 * POST /mock/modo  {"modo": "..."}  cambia el escenario y resetea la auditoría
 * GET  /mock/lotes                  qué recibió el servidor en cada POST /v4/sync
 */
import http from 'node:http';

let modo = 'ok';   // ok | html200 | rechaza | 501 | parcial | catalogo_dup
// Interruptor aparte del modo: cambiar de modo RESETEA el estado del mock (los
// AM recibidos, las asignaciones cerradas), y para probar la correccion de un
// rechazado hace falta rechazar el PM SIN perder el AM que cierra.
let rechazarPm = false;
// Que tipo rechaza el interruptor: 'pm' (por defecto) o 'cosecha'.
let rechazarTipo = 'pm';
let contador = 1000;
let lotes = [];
// Estado que hace que el mock se parezca al servidor de verdad: los AM que ya
// recibio, y las asignaciones que un PM ya cerro. Sin esto no se puede probar
// ni /v4/am_abiertos ni la regla de "el PM espera si su AM no llego".
let amRecibidos = new Map();   // am_guid -> {payload, personas:[ids]}
let cerradas = new Set();      // `${am_guid}|${personal_id}`
let ediciones = new Map();     // guid de am_edicion -> id del AM (idempotencia)
// Cosechas recibidas por sync, por guid: una partida armada sin red las manda
// en `cosecha_guids` (v0.1.65). No se resetea con el modo, como `partidas`.
let cosechasRecibidas = new Map(); // guid -> { fecha, peso }
// Postcosecha: las partidas creadas por sync y los dias de cosecha que quedan.
// El lot_code lo inventa el mock igual que el servidor: dddnnaa.
let partidas = new Map();      // guid -> { id, lot_code, payload, etapas, calidades }
let diasPendientes = [
  { fecha: '2026-08-17', cosechas: 2, sacos: 9, peso: 2779.7, cosecha_ids: [22, 23] },
  { fecha: '2026-08-20', cosechas: 1, sacos: 3, peso: 303.8, cosecha_ids: [31] },
];

// Espejo minimo de los catalogos, para poder resolver nombres en am_abiertos.
const NOMBRES = { 214: 'ALAVA TOMALA ERICKA', 301: 'BRIONES MERO JUAN',
                  26: 'HOLGUIN LUIS ALBERTO', 27: 'MENDOZA CARLOS RUBEN',
                  400: 'PACARI PEREZ ANA' };
const SUBTAREAS = { 88: 'COSECHA CACAO', 90: 'PODA DE FORMACION', 91: 'COSECHA EN PACARITAMBO' };
// Que modulo cierra cada subtarea. El criterio real es la unidad: lo que se
// paga por Libra lo cierra Cosecha, el resto el PM (Kevin, 2026-09-05).
const UNIDAD_DE_SUBTAREA = { 88: 4, 90: 2, 91: 4 };   // 4 Libra, 2 Jornal
const MODULO_DE_SUBTAREA = { 88: 'cosecha', 90: 'pm', 91: 'cosecha' };
const LOTES = { 1: '1', 5: '5', 6: 'Administrativos' };
const MODULOS = { 2: '02', 3: '03' };

const server = http.createServer((req, res) => {
  const cors = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, X-Device-Alias',
  };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  const json = (c, b) => { res.writeHead(c, { ...cors, 'Content-Type': 'application/json' }); res.end(JSON.stringify(b)); };

  if (req.url === '/mock/modo' && req.method === 'POST') {
    let b = ''; req.on('data', (c) => (b += c));
    return req.on('end', () => {
      modo = JSON.parse(b).modo; lotes = [];
      amRecibidos = new Map(); cerradas = new Set(); ediciones = new Map();
      json(200, { modo });
    });
  }
  if (req.url === '/mock/rechazar_pm' && req.method === 'POST') {
    let b = ''; req.on('data', (c) => (b += c));
    return req.on('end', () => {
      const d = JSON.parse(b);
      rechazarPm = !!d.on;
      rechazarTipo = d.tipo === 'cosecha' ? 'cosecha' : 'pm';
      json(200, { rechazarPm, rechazarTipo });
    });
  }
  if (req.url === '/mock/lotes') return json(200, lotes);

  // GET /v4/am_abiertos?fecha=&finca_id=
  // Una fila por (tarea AM, persona) que todavia no cerro nadie.
  if (req.url.startsWith('/v4/am_abiertos')) {
    const u = new URL(req.url, 'http://x');
    const fecha = u.searchParams.get('fecha');
    if (!fecha || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) {
      return json(400, { error: 'Falta el parametro fecha (YYYY-MM-DD)' });
    }
    const pedido = u.searchParams.get('modulo');
    const modulo = pedido === 'cosecha' || pedido === 'todos' ? pedido : 'pm';
    const asignaciones = [];
    let n = 1;
    for (const [guid, am] of amRecibidos) {
      if (!String(am.payload.fecha_proceso).startsWith(fecha)) continue;
      // Un registro = una persona: el AM ya trae personal_id en singular.
      const suyo = MODULO_DE_SUBTAREA[am.payload.subtarea_id] ?? 'pm';
      if (modulo !== 'todos' && (modulo === 'cosecha' ? suyo !== 'cosecha' : suyo !== 'pm')) continue;
      for (const pid of [am.payload.personal_id]) {
        if (!pid || cerradas.has(`${guid}|${pid}`)) continue;
        asignaciones.push({
          am_personal_id: n++, am_guid: guid, am_id: am.id,
          captura_guid: am.payload.captura_guid ?? null,
          fecha_proceso: am.payload.fecha_proceso,
          finca_id: am.payload.finca_id, responsable_id: am.payload.responsable_id,
          cultivo_id: am.payload.cultivo_id, lote_id: am.payload.lote_id,
          subtarea_id: am.payload.subtarea_id,
          personal_id: pid, trabajador: NOMBRES[pid] ?? `#${pid}`,
          lote: LOTES[am.payload.lote_id] ?? String(am.payload.lote_id),
          cultivo: 'CACAO',
          subtarea: SUBTAREAS[am.payload.subtarea_id] ?? 'Subtarea',
          modulos: (am.payload.modulo_ids ?? []).map((x) => MODULOS[x] ?? x).join(', ') || null,
          modulo_ids: (am.payload.modulo_ids ?? []).join(',') || null,
          unidad_labor_id: UNIDAD_DE_SUBTAREA[am.payload.subtarea_id] ?? 2,
          unidad_labor: (UNIDAD_DE_SUBTAREA[am.payload.subtarea_id] ?? 2) === 4 ? 'Libra' : 'Jornal',
        });
      }
    }
    return json(200, { server_time: new Date().toISOString(), fecha, modulo, asignaciones });
  }

  // Versiones fuera del rango real para no depender del build: 'ok' publica
  // una menor que cualquiera, 'version_nueva' una mayor que cualquiera.
  if (req.url === '/v4/version') return json(200, {
    version_code: modo === 'version_nueva' ? 999 : 1,
    version_name: modo === 'version_nueva' ? '9.9.9' : '0.0.1',
    disponible: true, bytes: 4 });

  if (req.url === '/v4/apk') {
    res.writeHead(200, { ...cors, 'Content-Type': 'application/vnd.android.package-archive' });
    return res.end('APK!');
  }

  if (req.url === '/v4/hora') return json(200, {
    server_time: new Date().toISOString(),
    server_epoch: Math.floor(Date.now() / 1000) + 7,   // desfase artificial
    timezone: 'America/Guayaquil' });

  if (req.url === '/v4/bootstrap') return json(200, {
    server_time: new Date().toISOString(),
    ventanas_horarias: { am: { inicio: '06:00', fin: '12:00' }, pm: { inicio: '13:00', fin: '18:00' } },
    retroactividad_dias: { am: 3, pm: 3, cosecha: 7, riego: 7, postcosecha: 30 },
    cosecha_subtarea_ids: [88], catalogos_version: 'mock-1' });

  // catálogo válido en forma pero con PK duplicada: revienta a mitad de la
  // transacción de escritura, que es justo lo que el ROLLBACK debe cubrir.
  // 'maestros_nuevos': el servidor tiene otra version que la descargada.
  if (req.url === '/v4/catalogos_version' && modo === 'catalogos_caido') {
    return json(500, { error: 'No se pudo consultar' });
  }
  if (req.url === '/v4/catalogos_version') return json(200, {
    version: modo === 'maestros_nuevos' ? 'mock-2' : 'mock-1' });

  if (req.url === '/v4/catalogos' && modo === 'catalogo_dup') return json(200, {
    version: 'mock-roto',
    fincas: [{ id: 9, nombre: 'FincaNueva', ha: 1 }],
    personal: [{ id: 999, nombre: 'X', id_finca: 9, rol: 1, rol_app: '1' }],
    lotes: [{ id: 1, lote: 'A', finca_id: 9, ha: 1, tiene_modulos: false },
            { id: 1, lote: 'B', finca_id: 9, ha: 2, tiene_modulos: false }],
    modulos: [], cultivos: [{ id: 1, nombre: 'C' }], tareas: [{ id: 3, nombre: 'T', cultivos_id: 1 }],
    subtareas: [{ id: 88, codigo: 'C', nombre: 'S', tarea_id: 3, unidad_labor_id: 4, tipo_pago_id: 1 }],
    ulabores: [{ id: 4, nombre: 'L' }] });

  if (req.url === '/v4/catalogos') return json(200, {
    version: modo === 'maestros_nuevos' ? 'mock-2' : 'mock-1',
    // DOS fincas, como en produccion: con una sola la app la preselecciona y
    // nunca se ejerce el camino de elegir responsable ANTES que la finca.
    fincas: [{ id: 1, nombre: 'Bellita', ha: 250 },
             { id: 2, nombre: 'Pacaritambo', ha: 90 }],
    // Deliberadamente desordenados y con un lote con NOMBRE: la app tiene que
    // mostrarlos 1, 5, Administrativos — y sin anteponerle "Lote" al nombre.
    lotes: [{ id: 6, lote: 'Administrativos', finca_id: 1, ha: 1.0, tiene_modulos: false },
            { id: 5, lote: '5', finca_id: 1, ha: 8.0, tiene_modulos: false },
            { id: 1, lote: '1', finca_id: 1, ha: 12.5, tiene_modulos: true },
            { id: 20, lote: '1', finca_id: 2, ha: 25.1, tiene_modulos: false }],
    // DOS modulos en el lote 1: con uno solo, la carga de riego por lote con
    // varios modulos marcados no se ejercita nunca.
    modulos: [{ id: 2, modulo: '02', lote_id: 1, ha: 3.2 },
              { id: 3, modulo: '03', lote_id: 1, ha: 2.8 }],
    cultivos: [{ id: 1, nombre: 'CACAO' }],
    tareas: [{ id: 3, nombre: 'COSECHA', cultivos_id: 1 },
             { id: 4, nombre: 'MANTENIMIENTO', cultivos_id: 1 }],
    // id_finca: cada finca tiene su propio juego de subtareas (78 en Bellita,
    // 21 en Pacaritambo en los datos reales). La 91 es de la finca 2 y NO
    // tiene que aparecer trabajando en Bellita.
    subtareas: [{ id: 88, codigo: 'C-01', nombre: 'COSECHA CACAO', tarea_id: 3, id_finca: 1, unidad_labor_id: 4, tipo_pago_id: 1 },
                { id: 90, codigo: 'M-07', nombre: 'PODA DE FORMACION', tarea_id: 4, id_finca: 1, unidad_labor_id: 2, tipo_pago_id: 2 },
                { id: 91, codigo: 'C-09', nombre: 'COSECHA EN PACARITAMBO', tarea_id: 3, id_finca: 2, unidad_labor_id: 4, tipo_pago_id: 1 }],
    ulabores: [{ id: 4, nombre: 'Libra' }, { id: 2, nombre: 'Jornal' }],
    // rol 8 = responsable de campo. Es el filtro del selector de Responsable:
    // HOLGUIN tiene que aparecer ahi y los dos operarios NO.
    personal: [{ id: 214, nombre: 'ALAVA TOMALA ERICKA', id_finca: 1, rol: 13, rol_app: '1' },
               { id: 301, nombre: 'BRIONES MERO JUAN', id_finca: 1, rol: 13, rol_app: '1' },
               { id: 26, nombre: 'HOLGUIN LUIS ALBERTO', id_finca: 1, rol: 8, rol_app: '2' },
               { id: 400, nombre: 'PACARI PEREZ ANA', id_finca: 2, rol: 13, rol_app: '1' },
               { id: 27, nombre: 'MENDOZA CARLOS RUBEN', id_finca: 2, rol: 8, rol_app: '2' }] });

  // 'pc_caido': sin red para postcosecha (v0.1.65), el resto responde.
  if (modo === 'pc_caido' && (req.url.startsWith('/v4/postcosecha_') || req.url === '/v4/sync')) {
    return json(503, { error: 'sin red' });
  }

  // Simula una base restaurada: el servidor "olvida" una partida (v0.1.65).
  if (req.url.startsWith('/mock/olvidar_partida')) {
    const lc = new URL(req.url, 'http://x').searchParams.get('lot_code');
    for (const [g, x] of partidas) if (x.lot_code === lc) partidas.delete(g);
    return json(200, { ok: true });
  }

  if (req.url.startsWith('/v4/postcosecha_estado')) {
    const guids = (new URL(req.url, 'http://x').searchParams.get('guids') ?? '').split(',').filter((g) => g);
    return json(200, { server_time: new Date().toISOString(), estados: guids.map((g) => {
      const x = partidas.get(g);
      return { guid: g, existe: !!x, lot_code: x?.lot_code ?? null, cerrada: !!x?.cerrada };
    }) });
  }

  if (req.url.startsWith('/v4/postcosecha_pendientes')) {
    const tomadas = new Set([...partidas.values()].flatMap((p) => p.payload.cosecha_ids ?? []));
    // `desde` recorta la ventana igual que V4.php: la pantalla pide por
    // defecto los ultimos 30 dias y solo trae lo viejo si se lo piden.
    const desde = new URL(req.url, 'http://x').searchParams.get('desde');
    return json(200, {
      server_time: new Date().toISOString(),
      dias: diasPendientes
        .filter((d) => !desde || d.fecha >= desde)
        .map((d) => ({ ...d, cosecha_ids: d.cosecha_ids.filter((i) => !tomadas.has(i)),
          // Ultimo consecutivo usado ese dia, como pc_lot_code_seq.
          seq_usado: [...partidas.values()].filter((x) => x.fecha_cosecha === d.fecha).length }))
        .filter((d) => d.cosecha_ids.length > 0),
    });
  }

  if (req.url.startsWith('/v4/postcosecha_abiertas')) {
    return json(200, {
      server_time: new Date().toISOString(),
      partidas: [...partidas.values()]
        .filter((p) => !p.cerrada)
        .map((p) => ({
          id: p.id, guid: p.guid, lot_code: p.lot_code,
          fecha_cosecha: p.fecha_cosecha, fecha_inicio: p.payload.fecha_inicio,
          peso_lote: p.peso_lote, peso_mallas: Number(p.payload.peso_mallas),
          peso_baba: Math.round((p.peso_lote - Number(p.payload.peso_mallas)) * 100) / 100,
          comentario: p.payload.comentario ?? null,
          supervisor_id: p.payload.supervisor_id, supervisor: NOMBRES[p.payload.supervisor_id] ?? null,
          etapa: p.etapas.length ? p.etapas[p.etapas.length - 1].etapa : null,
          etapas: p.etapas,
          cal_ferm: p.calFerm,
          cal_secado: p.calSec,
          cosechas: (p.payload.cosecha_ids ?? []).length + (p.payload.cosecha_guids ?? []).length,
        })),
    });
  }

  if (req.url === '/v4/sync' && req.method === 'POST') {
    let b = ''; req.on('data', (c) => (b += c));
    return req.on('end', () => {
      const { records } = JSON.parse(b);
      lotes.push({ n: records.length, guids: records.map((r) => r.guid),
                   fechas: records.map((r) => r.created_at_device),
                   // Los registros completos: las pruebas de AM/PM verifican
                   // el payload exacto contra lo que espera sync_am/sync_pm.
                   records });
      if (modo === '501') return json(501, { error: 'no implementado' });
      if (modo === 'html200') {
        res.writeHead(200, { ...cors, 'Content-Type': 'text/html' });
        return res.end('<html><body>portal cautivo del wifi</body></html>');
      }
      let rs = [];
      for (const [i, r] of records.entries()) {
        // Rechazo tipico y CORREGIBLE de un PM: el cierre quedo antes de la
        // hora del AM. El servidor real no marca la tarea como cerrada en ese
        // caso, asi que no se toca `cerradas` -- por eso va antes del bloque
        // del PM y no adentro. Va por interruptor y no por modo para no perder
        // los AM ya recibidos.
        if (rechazarPm && r.tipo === rechazarTipo) {
          rs.push({ guid: r.guid, status: 'rejected',
                    reason: 'hora_cierre anterior a la hora de la tarea AM' });
          continue;
        }
        if (modo === 'rechaza' && i === 0) {
          // El texto imita al del servidor real: nombres, sin ids ni jerga.
          // Verificado con curl contra V4.php el 2026-09-02.
          rs.push({ guid: r.guid, status: 'rejected',
                    reason: 'la subtarea COSECHA CACAO no existe o esta inactiva' });
          continue;
        }
        if (r.tipo === 'pm' || r.tipo === 'cosecha') {
          // Un PM cierra un AM. Si el AM todavia no llego, el guid se OMITE de
          // results: el telefono lo deja PENDIENTE y lo reintenta. Es la misma
          // regla del servidor de verdad.
          const am = r.payload?.am_guid ? amRecibidos.get(r.payload.am_guid) : null;
          if (!am) continue;
          const suyo = MODULO_DE_SUBTAREA[am.payload.subtarea_id] ?? 'pm';
          if (r.tipo === 'cosecha' && suyo !== 'cosecha') {
            rs.push({ guid: r.guid, status: 'rejected',
                      reason: 'esa tarea de la manana no es de cosecha: se cierra desde el PM' });
            continue;
          }
          if (r.tipo === 'pm' && suyo === 'cosecha') {
            rs.push({ guid: r.guid, status: 'rejected',
                      reason: 'esa tarea es de Cosecha y se cierra desde su propia pantalla, no desde el PM' });
            continue;
          }
          // Mismo criterio que sync_sacos_modulo() de V4.php.
          const delAm = am.payload.modulo_ids ?? [];
          const malSaco = r.tipo !== 'cosecha' ? null : (r.payload.sacos ?? []).find((s) =>
            s.modulo_id == null ? delAm.length > 1 : !delAm.includes(s.modulo_id));
          if (malSaco) {
            rs.push({ guid: r.guid, status: 'rejected',
                      reason: `el saco ${malSaco.numero} no dice de que modulo es, o no esta en la tarea de la manana` });
            continue;
          }
          const k = `${r.payload.am_guid}|${am.payload.personal_id}`;
          if (cerradas.has(k)) {
            rs.push({ guid: r.guid, status: 'rejected', reason: 'esa asignacion AM ya fue cerrada' });
            continue;
          }
          cerradas.add(k);
          if (r.tipo === 'cosecha') {
            cosechasRecibidas.set(r.guid, {
              fecha: String(r.payload.hora_cierre ?? '').slice(0, 10),
              peso: (r.payload.sacos ?? []).reduce((a, s) => a + Number(s.libras ?? 0), 0),
            });
          }
          // El id que vuelve es SIEMPRE el del AM, tambien en cosecha.
          rs.push({ guid: r.guid, status: 'created', id: am.id });
          continue;
        }
        if (r.tipo === 'am_edicion') {
          // Mismo contrato que sync_am_edicion() de V4.php.
          if (ediciones.has(r.guid)) {
            rs.push({ guid: r.guid, status: 'duplicate', id: ediciones.get(r.guid) });
            continue;
          }
          const am = amRecibidos.get(r.payload?.am_guid);
          if (!am) continue;
          const k = `${r.payload.am_guid}|${am.payload.personal_id}`;
          if (cerradas.has(k)) {
            rs.push({ guid: r.guid, status: 'rejected',
                      reason: 'esa tarea de la manana ya fue cerrada: no se puede editar' });
            continue;
          }
          if (r.payload.accion === 'anular') {
            cerradas.add(k);
          } else {
            for (const c of ['cultivo_id', 'lote_id', 'subtarea_id', 'modulo_ids']) {
              am.payload[c] = r.payload[c];
            }
          }
          ediciones.set(r.guid, am.id);
          rs.push({ guid: r.guid, status: 'created', id: am.id });
          continue;
        }
        if (r.tipo === 'pc_proceso') {
          const p = r.payload ?? {};
          // Mismas reglas que sync_pc_proceso() de V4.php: una cosecha que ya
          // entro en otra partida rechaza; una por guid que no llego, espera.
          const tomadas = new Set([...partidas.values()].flatMap((x) => x.payload.cosecha_ids ?? []));
          if ((p.cosecha_ids ?? []).some((i) => tomadas.has(i))) {
            rs.push({ guid: r.guid, status: 'rejected',
                      reason: 'una de las cosechas elegidas ya entro en otra partida: vuelve a traer los dias pendientes' });
            continue;
          }
          const propias = (p.cosecha_guids ?? []).map((g) => cosechasRecibidas.get(g));
          if (propias.some((x) => !x)) continue;
          const delServidor = diasPendientes.find((d) => (p.cosecha_ids ?? []).some((i) => d.cosecha_ids.includes(i)));
          const fechas = [delServidor?.fecha, ...propias.map((x) => x.fecha)].filter((x) => !!x).sort();
          const dia = { fecha: fechas[0],
            peso: (delServidor?.peso ?? 0) + propias.reduce((a, x) => a + x.peso, 0) };
          const id = ++contador;
          // El consecutivo por dia, como pc_lot_code_seq.
          const ddd = String(Math.floor((new Date(dia.fecha) - new Date(dia.fecha.slice(0, 4) + '-01-01')) / 86400000) + 1).padStart(3, '0');
          const nn = String([...partidas.values()].filter((x) => x.fecha_cosecha === dia.fecha).length + 1).padStart(2, '0');
          partidas.set(r.guid, {
            id, guid: r.guid, lot_code: `${ddd}${nn}${dia.fecha.slice(2, 4)}`,
            fecha_cosecha: dia.fecha, peso_lote: dia.peso, payload: p,
            etapas: [], calFerm: null, calSec: [], cerrada: false,
          });
          rs.push({ guid: r.guid, status: 'created', id, lot_code: partidas.get(r.guid).lot_code });
          continue;
        }
        if (r.tipo === 'pc_etapa' || r.tipo === 'pc_calidad_ferm'
            || r.tipo === 'pc_calidad_sec' || r.tipo === 'pc_resultado') {
          // Sin la partida el guid se OMITE: la cola reintenta. Misma regla
          // que el PM sin su AM.
          const part = partidas.get(r.payload?.proceso_guid);
          if (!part) continue;
          if (r.tipo === 'pc_etapa') {
            if (part.etapas.some((e) => e.etapa === r.payload.etapa)) {
              rs.push({ guid: r.guid, status: 'rejected',
                        reason: `la etapa ${r.payload.etapa} de la partida ${part.lot_code} ya estaba registrada` });
              continue;
            }
            part.etapas.push({ etapa: r.payload.etapa, inicio: r.payload.inicio,
                               fin: r.payload.fin ?? null, comentario: r.payload.comentario || null });
          } else if (r.tipo === 'pc_calidad_ferm') {
            part.calFerm = { fecha_muestra: r.payload.fecha_muestra, buena: r.payload.buena,
                             ligera: r.payload.ligera, violeta: r.payload.violeta };
          } else if (r.tipo === 'pc_calidad_sec') {
            const q = r.payload;
            // `humedad_promedio` es columna generada en la base real: el mock
            // la calcula para devolver lo mismo que devolveria el servidor.
            part.calSec.push({
              etapa: q.etapa, fecha_muestra: q.fecha_muestra,
              humedad_1: q.humedad_1, humedad_2: q.humedad_2, humedad_3: q.humedad_3,
              humedad_promedio: Math.round(((q.humedad_1 + q.humedad_2 + q.humedad_3) / 3) * 1000) / 1000,
              granos_muestra: q.granos_muestra ?? null,
              indice_grano_g: q.indice_grano_g ?? null,
              granos_vacios_pct: q.granos_vacios_pct ?? null,
            });
          } else {
            part.cerrada = true;
          }
          rs.push({ guid: r.guid, status: 'created', id: part.id });
          continue;
        }
        const id = ++contador;
        if (r.tipo === 'am') amRecibidos.set(r.guid, { id, payload: r.payload ?? {} });
        rs.push({ guid: r.guid, status: 'created', id });
      }
      if (modo === 'parcial') rs = rs.slice(0, Math.floor(rs.length / 2));
      json(200, { server_time: new Date().toISOString(), results: rs });
    });
  }
  json(404, { error: 'not found' });
});

server.listen(8098, () => console.log('mock V4 en :8098'));
