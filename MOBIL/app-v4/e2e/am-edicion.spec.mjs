/**
 * Pruebas e2e de la edicion de tareas AM abiertas (v0.1.60).
 *
 * Verifica lo que no se ve leyendo el codigo:
 *  - la lista "Abiertas" muestra una tarjeta por tarea, con lo cargado aqui;
 *  - editar una tarea ENVIADA manda `am_edicion` (anular / modificar) con el
 *    am_guid del AM original, y la persona nueva viaja como `am` con el mismo
 *    captura_guid;
 *  - el guid del AM no cambia y no se reenvia;
 *  - la cola manda am_edicion antes que am, y am antes que pm;
 *  - una tarea cerrada en otro equipo desaparece de la lista con red;
 *  - una edicion rechazada queda RECHAZADA con su motivo.
 *
 * Requiere: build de desarrollo servido en :8099 y mock-v4.mjs en :8098.
 */
import { chromium } from 'playwright';

const APP = 'http://localhost:8099';
const MOCK = 'http://localhost:8098';
const modo = (m) => fetch(`${MOCK}/mock/modo`, { method: 'POST', body: JSON.stringify({ modo: m }) });
const lotes = () => fetch(`${MOCK}/mock/lotes`).then((r) => r.json());
const recibidos = async () => (await lotes()).flatMap((l) => l.records ?? []);

let fallos = 0;
const ok = (n, c, d = '') => {
  if (!c) fallos++;
  console.log(`${c ? 'PASS' : 'FAIL'} ${n}${d ? ' — ' + d : ''}`);
};

const browser = await chromium.launch({
  args: ['--no-sandbox'],
  ...(process.env.PW_CHROMIUM ? { executablePath: process.env.PW_CHROMIUM } : {}),
});
const p = await browser.newPage();
const errs = [];
p.on('pageerror', (e) => errs.push(e.message));
const t = (ms) => p.waitForTimeout(ms);

const raiz = 'app-am';
const campo = (texto) => p.locator(`${raiz} ion-item`, { hasText: texto }).first();
const enModal = (sel, texto) => p.locator(`ion-modal ${sel}`, { hasText: texto }).first();
const flecha = (cual) => p.locator(`${raiz} ion-button.paso-${cual}`);
const boton = (texto) => p.locator(`${raiz} ion-button`, { hasText: texto }).first();
const tarjetas = () => p.locator('app-am-abiertas ion-list.tarjeta-abierta');
const conteo = () => p.evaluate(() => window['__lagricontrol'].sync.conteo());
const esperarModalCerrado = () =>
  p.waitForFunction(() => document.querySelectorAll('ion-modal.show-modal').length === 0, { timeout: 5000 });

async function elegirUno(etiqueta, opcion) {
  await campo(etiqueta).click();
  await t(400);
  await enModal('ion-radio', opcion).click();
  await esperarModalCerrado();
  await t(250);
}
async function elegirVarios(etiqueta, opciones) {
  await campo(etiqueta).click();
  await t(500);
  for (const o of opciones) {
    await enModal('ion-checkbox', o).click();
    await t(150);
  }
  await p.locator('ion-modal ion-button', { hasText: 'Listo' }).first().click();
  await esperarModalCerrado();
  await t(250);
}
async function abrirAbiertas() {
  await p.locator(`${raiz} ion-segment-button[value="abiertas"]`).click();
  await t(2500);
}

// ------------------------------------------------------------------
// 0. Configuracion, catalogos y un AM de dos personas, enviado
// ------------------------------------------------------------------
await modo('ok');
await p.goto(`${APP}/configuracion`, { waitUntil: 'networkidle' });
await t(2500);
await p.locator('ion-input[placeholder="https://servidor.com/v4"] input').fill(`${MOCK}/v4`);
await p.locator('ion-input[placeholder="TABLET-BELLITA-02"] input').fill('tablet-e2e');
await p.getByText('Guardar', { exact: true }).click();
await t(1800);
await p.goto(`${APP}/menu`, { waitUntil: 'networkidle' });
await t(1500);
await p.locator('button.celda', { hasText: 'Actualizar Maestros' }).click();
await t(2500);

await p.locator('button.celda', { hasText: 'AM' }).first().click();
await t(1500);
ok('01 la pantalla AM tiene los submodulos Nueva y Abiertas',
  (await p.locator(`${raiz} ion-segment-button`).count()) === 2);
await elegirUno('Finca', 'Bellita');
await elegirUno('Responsable', 'HOLGUIN');
await flecha('siguiente').click();
await t(700);
await elegirUno('Cultivo', 'CACAO');
await elegirUno('Lote', 'Lote 1');
await elegirVarios('Módulos', ['Módulo 02']);
await elegirUno('Tarea', 'MANTENIMIENTO');
await elegirUno('Subtarea', 'PODA DE FORMACION');
await elegirVarios('Seleccionar personal', ['ALAVA', 'BRIONES']);
await p.locator(`${raiz} ion-input input`).first().fill('primera carga');
await flecha('siguiente').click();
await t(700);
await boton('Guardar 1 tarea').click();
await t(3500);

const am0 = (await recibidos()).filter((r) => r.tipo === 'am');
const guidAlava = am0.find((r) => r.payload.personal_id === 214)?.guid;
const guidBriones = am0.find((r) => r.payload.personal_id === 301)?.guid;
const captura = am0[0]?.payload.captura_guid;
ok('02 el AM original llego al servidor', am0.length === 2 && !!guidAlava && !!guidBriones, `n=${am0.length}`);

// ------------------------------------------------------------------
// 1. Lista de abiertas
// ------------------------------------------------------------------
await p.locator('button.celda', { hasText: 'AM' }).first().click();
await t(1500);
await abrirAbiertas();
ok('03 una tarjeta por tarea', (await tarjetas().count()) === 1, `n=${await tarjetas().count()}`);
const txt1 = await tarjetas().first().innerText();
ok('04 la tarjeta muestra lote, modulo, subtarea y personas',
  /Lote 1\s*·\s*Mód\. 02/.test(txt1) && txt1.includes('PODA DE FORMACION') && txt1.includes('2 persona'),
  txt1.replace(/\n/g, ' | '));

// ------------------------------------------------------------------
// 2. Editar: agregar modulo 03, quitar a BRIONES, agregar a HOLGUIN
// ------------------------------------------------------------------
await tarjetas().first().locator('ion-item').click();
await t(1500);
ok('05 entra a editar en el paso de la tarea',
  (await p.locator('ion-title', { hasText: 'Editar tarea AM' }).isVisible()) &&
  (await p.locator(`${raiz} .paso`).innerText()) === '2 / 3');
ok('06 editando no se puede quitar la tarea ni agregar otra',
  (await boton('Quitar').count()) === 0 && (await boton('Siguiente tarea').count()) === 0);
ok('07 se ve el comentario anterior',
  (await p.locator(`${raiz} ion-item`, { hasText: 'Comentario anterior' }).innerText()).includes('primera carga'));

await elegirVarios('Módulos', ['Módulo 03']);
await elegirVarios('Seleccionar personal', ['BRIONES', 'HOLGUIN']);
ok('08 la persona agregada se marca como nueva',
  (await p.locator(`${raiz} ion-item`, { hasText: 'HOLGUIN' }).last().innerText()).includes('Nueva en la tarea'));
await p.locator(`${raiz} ion-input input`).first().fill('se agrego el 03');
await flecha('siguiente').click();
await t(700);
await boton('Guardar cambios').click();
await t(800);
const alerta = await p.locator('ion-alert').innerText();
ok('09 quitar personal pide confirmacion y nombra a quien sale', alerta.includes('BRIONES'),
  alerta.replace(/\n/g, ' ').slice(0, 100));
await p.locator('ion-alert button', { hasText: 'Continuar' }).click();
await t(4000);

const todos = await recibidos();
const ed = todos.filter((r) => r.tipo === 'am_edicion');
const anul = ed.find((r) => r.payload.accion === 'anular');
const modi = ed.find((r) => r.payload.accion === 'modificar');
ok('10 quitar a BRIONES viaja como anular con el guid de su AM',
  anul?.payload.am_guid === guidBriones && anul?.payload.trabajador_id === 301, JSON.stringify(anul?.payload));
ok('11 a ALAVA le llega modificar con los modulos nuevos y solo el comentario nuevo',
  modi?.payload.am_guid === guidAlava &&
  JSON.stringify(modi?.payload.modulo_ids) === '[2,3]' &&
  modi?.payload.comentario === 'se agrego el 03' &&
  modi?.payload.lote_id === 1 && modi?.payload.subtarea_id === 90,
  JSON.stringify(modi?.payload));
const nuevo = todos.filter((r) => r.tipo === 'am' && r.payload.personal_id === 26);
ok('12 HOLGUIN viaja como AM nuevo con la misma captura y el comentario acumulado',
  nuevo.length === 1 && nuevo[0].payload.captura_guid === captura &&
  nuevo[0].payload.comentario === 'primera carga | se agrego el 03' &&
  JSON.stringify(nuevo[0].payload.modulo_ids) === '[2,3]',
  JSON.stringify(nuevo[0]?.payload));
ok('13 los AM originales no se reenviaron',
  todos.filter((r) => r.guid === guidAlava || r.guid === guidBriones).length === 2);
ok('14 la edicion no lleva campos que el servidor no use',
  !('fecha_proceso' in (modi?.payload ?? {})) && !('finca_id' in (modi?.payload ?? {})));
const c1 = await conteo();
ok('15 todo quedo enviado', c1.pendientes === 0 && c1.rechazados === 0, JSON.stringify(c1));

// ------------------------------------------------------------------
// 3. La lista refleja la edicion
// ------------------------------------------------------------------
await t(1500);
ok('16 al guardar vuelve a la lista de abiertas', (await tarjetas().count()) >= 1);
const txt2 = await tarjetas().first().innerText();
ok('17 la tarjeta queda con modulos 02, 03 y dos personas',
  /Mód\. 02, 03/.test(txt2) && txt2.includes('2 persona'), txt2.replace(/\n/g, ' | '));

// ------------------------------------------------------------------
// 4. Rechazo: la tarea se cierra en "otro equipo" mientras se edita
// ------------------------------------------------------------------
await tarjetas().first().locator('ion-item').click();
await t(1200);
await p.evaluate((g) => window['__lagricontrol'].sync.enqueue('pm', {
  am_guid: g, trabajador_id: 214, cantidad: 1, hora_cierre: '2026-10-14T15:00:00-05:00' }), guidAlava);
await t(2500);
await p.locator(`${raiz} ion-input input`).first().fill('tarde');
await flecha('siguiente').click();
await t(600);
await boton('Guardar cambios').click();
await t(4000);
const c2 = await conteo();
ok('18 la edicion sobre una tarea ya cerrada queda RECHAZADA', c2.rechazados === 1, JSON.stringify(c2));

await abrirAbiertas();
const txt3 = (await tarjetas().count()) > 0 ? await tarjetas().first().innerText() : '';
ok('19 con red, la persona cerrada en otro equipo sale de la lista',
  txt3.includes('1 persona'), txt3.replace(/\n/g, ' | '));

// Registros: la edicion se lista dentro de AM con su motivo.
await p.goto(`${APP}/registros`, { waitUntil: 'networkidle' });
await t(2000);
await p.locator('app-registros ion-segment-button[value="enviados"]').click();
await t(1500);
const reg = await p.locator('app-registros ion-content').innerText();
ok('20 Registros muestra la edicion rechazada con motivo legible',
  reg.includes('AM · Edición') && reg.includes('ya fue cerrada'), reg.replace(/\n/g, ' ').slice(0, 200));

// ------------------------------------------------------------------
// 5. Prioridad de la cola: am_edicion, am, el resto
// ------------------------------------------------------------------
await modo('html200');
await p.evaluate(async () => {
  const s = window['__lagricontrol'].sync;
  await s.enqueue('pm', { am_guid: '00000000-0000-4000-8000-000000000001', cantidad: 1 });
  await new Promise((r) => setTimeout(r, 1100));
  await s.enqueue('am', { personal_id: 214 });
  await new Promise((r) => setTimeout(r, 1100));
  await s.enqueue('am_edicion', { am_guid: '00000000-0000-4000-8000-000000000002', accion: 'anular' });
});
await t(1500);
await modo('ok');
await p.evaluate(() => window['__lagricontrol'].sync.flush('e2e', true));
await t(2500);
const primero = (await lotes())[0]?.records.map((r) => r.tipo) ?? [];
ok('21 la cola manda am_edicion, despues am, despues pm',
  JSON.stringify(primero) === JSON.stringify(['am_edicion', 'am', 'pm']), JSON.stringify(primero));

ok('22 sin errores de JavaScript', errs.length === 0, errs.join(' | ').slice(0, 200));

await browser.close();
console.log(fallos === 0 ? '\nTODO OK' : `\n${fallos} FALLO(S)`);
process.exit(fallos === 0 ? 0 : 1);
