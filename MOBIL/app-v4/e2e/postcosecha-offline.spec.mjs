/**
 * Postcosecha sin red (v0.1.65).
 *
 *  - los dias de cosecha sin partida se guardan con Actualizar Maestros y al
 *    abrir la app, y sin red se eligen de esa lista;
 *  - la partida abierta sin red muestra un numero PROVISIONAL dddnnaa;
 *  - el definitivo lo da el servidor en orden de llegada: si otro equipo ya
 *    tomo el 01 del dia, a este le toca el 02;
 *  - el numero definitivo se sigue viendo sin red;
 *  - lo que tomo una partida de este equipo no se ofrece otra vez;
 *  - una cosecha capturada aqui y todavia sin enviar sirve para la partida
 *    (viaja por `cosecha_guids`);
 *  - si la partida se rechaza, sus etapas no quedan pendientes para siempre.
 *
 * Requiere: build de desarrollo servido en :8099 y mock-v4.mjs RECIEN
 * arrancado en :8098 (guarda las partidas entre corridas).
 */
import { chromium } from 'playwright';

const APP = 'http://localhost:8099';
const MOCK = 'http://localhost:8098';
const modo = (m) => fetch(`${MOCK}/mock/modo`, { method: 'POST', body: JSON.stringify({ modo: m }) });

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
const raiz = 'app-postcosecha';
const campo = (texto) => p.locator(`${raiz} ion-item`, { hasText: texto }).first();
const boton = (texto) => p.locator(`${raiz} ion-button`, { hasText: texto }).first();
const inputDe = (clase) => p.locator(`${raiz} .${clase} input`).first();
const lista = () => p.locator(`${raiz} ion-item.registro`);
const esperarModalCerrado = () =>
  p.waitForFunction(() => document.querySelectorAll('ion-modal.show-modal').length === 0, { timeout: 5000 });
const conteo = () => p.evaluate(() => window['__lagricontrol'].sync.conteo());

async function abrirPartida(indiceDia) {
  await boton('Nuevo registro').click();
  await t(1800);
  await p.locator(`${raiz} ion-checkbox.ver-todo-pendiente`).click();
  await t(1500);
  await campo('Seleccionar lotes').click();
  await t(700);
  const casillas = p.locator('ion-modal ion-checkbox');
  const n = await casillas.count();
  const textos = (await casillas.allInnerTexts()).map((x) => x.replace(/\n/g, ' '));
  await casillas.nth(indiceDia).click();
  await t(300);
  await p.mouse.click(8, 8);
  await esperarModalCerrado();
  await t(300);
  await inputDe('peso-mallas').fill('20');
  await inputDe('peso-mallas').blur();
  await t(300);
  await campo('Supervisor').click();
  await t(500);
  await p.locator('ion-modal ion-radio', { hasText: 'HOLGUIN' }).first().click();
  await esperarModalCerrado();
  await t(300);
  const banner = await p.locator(`${raiz} .dias-sin-red`).count();
  await boton('Iniciar presecado').click();
  await t(2500);
  return { n, textos, banner };
}

// 0. Configuracion y maestros: aqui se guardan los dias de cosecha.
await modo('ok');
await p.goto(`${APP}/configuracion`, { waitUntil: 'networkidle' });
await t(2500);
await p.locator('ion-input[placeholder="https://servidor.com/v4"] input').fill(`${MOCK}/v4`);
await p.locator('ion-input[placeholder="TABLET-BELLITA-02"] input').fill('tablet-e2e');
await p.getByText('Guardar', { exact: true }).click();
await t(1800);

// Otro equipo toma el 01 del 17-08 (la cosecha 23) ANTES de que este baje la
// lista: la lista guardada trae el dia con la 22 sola y seq_usado = 1.
const otro = await fetch(`${MOCK}/v4/sync`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ device_alias: 'otro-equipo', device_clock_offset: 0, records: [
    { tipo: 'pc_proceso', guid: 'f1f0e000-0000-4000-8000-000000000001',
      created_at_device: '2026-08-18T08:00:00-05:00',
      payload: { supervisor_id: 26, fecha_inicio: '2026-08-18T08:00:00-05:00', peso_mallas: 10, cosecha_ids: [23] } },
  ] }),
}).then((r) => r.json());
ok('01 el otro equipo se lleva el 2290126', otro.results?.[0]?.lot_code === '2290126', JSON.stringify(otro.results));

await p.goto(`${APP}/menu`, { waitUntil: 'networkidle' });
await t(1500);
await p.locator('button.celda', { hasText: 'Actualizar Maestros' }).click();
await t(3000);

// Una tarea AM de cosecha del 25-08 ya en el servidor: su cosecha se va a
// capturar en este equipo SIN red mas abajo.
const amPropio = 'a11ce000-0000-4000-8000-000000000025';
// El mock olvida los AM al cambiar de modo: se vuelve a sembrar antes de enviar.
const sembrarAm = () => fetch(`${MOCK}/v4/sync`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({ device_alias: 'sembrador', device_clock_offset: 0, records: [
    { tipo: 'am', guid: amPropio, created_at_device: '2026-08-25T07:00:00-05:00',
      payload: { captura_guid: 'a11ce000-0000-4000-8000-0000000000aa', fecha_proceso: '2026-08-25T07:00:00-05:00',
        finca_id: 1, responsable_id: 26, cultivo_id: 1, lote_id: 1, subtarea_id: 88, modulo_ids: [2], personal_id: 214 } },
  ] }),
});
await sembrarAm();

// 1. Sin red: la partida se abre con los dias guardados y numero provisional.
await modo('pc_caido');
await p.goto(`${APP}/postcosecha`, { waitUntil: 'networkidle' });
await t(2500);
const a1 = await abrirPartida(0);
ok('02 sin red los dias de cosecha salen de la lista guardada', a1.n === 2 && a1.textos[0].includes('2026-08-17'),
  JSON.stringify(a1.textos));
ok('03 y se avisa que es la lista guardada', a1.banner === 1);
const txt1 = (await lista().first().innerText()).replace(/\n/g, ' ');
ok('04 la partida sin red muestra el provisional que sigue al ultimo del servidor (02)',
  txt1.includes('2290226') && /provisional/i.test(txt1), txt1);

// 2. Vuelve la red: el servidor numera en orden de llegada.
await modo('ok');
await p.evaluate(() => window['__lagricontrol'].sync.flush('e2e', true));
await t(3000);
await p.goto(`${APP}/postcosecha`, { waitUntil: 'networkidle' });
await t(2500);
const txt2 = (await lista().allInnerTexts()).join(' | ').replace(/\n/g, ' ');
ok('05 con el ACK queda el definitivo 2290226, sin la marca de provisional',
  txt2.includes('2290226') && !/provisional/i.test(txt2), txt2);

// 3. Otra vez sin red: el numero definitivo se sigue viendo (el bug reportado).
await modo('pc_caido');
await p.goto(`${APP}/postcosecha`, { waitUntil: 'networkidle' });
await t(2500);
const txt3 = (await lista().allInnerTexts()).join(' | ').replace(/\n/g, ' ');
ok('06 sin red la partida enviada muestra su numero definitivo', txt3.includes('2290226'), txt3);

// 4. Lo que tomo una partida de este equipo no se vuelve a ofrecer.
const a2 = await abrirPartida(0);
ok('07 sin red el dia ya usado aqui no se ofrece otra vez',
  a2.n === 1 && a2.textos[0].includes('2026-08-20'), JSON.stringify(a2.textos));
const txt4 = (await lista().allInnerTexts()).join(' | ').replace(/\n/g, ' ');
ok('08 la segunda partida sin red tiene su propio provisional del 20-08', txt4.includes('2320126'), txt4);

// 5. Registros dice lo mismo.
await p.goto(`${APP}/registros`, { waitUntil: 'networkidle' });
await t(2000);
const reg = (await p.locator('app-registros ion-content').innerText()).replace(/\n/g, ' ');
ok('09 Registros muestra la partida pendiente con su provisional', reg.includes('Partida 2320126 (provisional)'), reg.slice(0, 220));
const c = await conteo();
ok('10 la partida sin red queda pendiente, no rechazada', c.pendientes >= 1 && c.rechazados === 0, JSON.stringify(c));

// 6. Una cosecha capturada aqui sin red sirve para armar la partida.
await p.goto(`${APP}/postcosecha`, { waitUntil: 'networkidle' });
await t(2000);
const guidCosecha = await p.evaluate((am) => window['__lagricontrol'].sync.enqueue('cosecha', {
  am_guid: am, trabajador_id: 214, responsable_id: 26, hora_cierre: '2026-08-25T15:00:00-05:00',
  sacos: [{ numero: 1, libras: 100, modulo_id: 2 }], total_sacos: 1, total_peso: 100 }), amPropio);
await t(1500);
const a3 = await abrirPartida(0);
ok('11 la cosecha propia sin enviar aparece como dia de cosecha',
  a3.n === 1 && a3.textos[0].includes('2026-08-25') && a3.textos[0].includes('100 lb'), JSON.stringify(a3.textos));
const txt5 = (await lista().allInnerTexts()).join(' | ').replace(/\n/g, ' ');
ok('12 y la partida tiene su provisional del 25-08', txt5.includes('2370126'), txt5);

// 7. Una partida que el servidor va a rechazar, con una etapa detras.
const guidMala = await p.evaluate(() => window['__lagricontrol'].sync.enqueue('pc_proceso', {
  supervisor_id: 26, fecha_inicio: '2026-08-26T08:00:00-05:00', peso_mallas: 5, cosecha_ids: [22] }));
await p.evaluate((g) => window['__lagricontrol'].sync.enqueue('pc_etapa', {
  proceso_guid: g, etapa: 'presecado', inicio: '2026-08-26T08:00:00-05:00', fin: '2026-08-27T08:00:00-05:00' }), guidMala);
await t(800);

// 8. Vuelve la red.
await modo('ok');
await sembrarAm();
await p.evaluate(() => window['__lagricontrol'].sync.flush('e2e', true));
await t(4000);
const todos = (await fetch(`${MOCK}/mock/lotes`).then((r) => r.json())).flatMap((l) => l.records ?? []);
const conGuid = todos.find((r) => r.tipo === 'pc_proceso' && (r.payload.cosecha_guids ?? []).includes(guidCosecha));
ok('13 la partida viaja con el guid de la cosecha propia y sin id de servidor',
  !!conGuid && (conGuid.payload.cosecha_ids ?? []).length === 0, JSON.stringify(conGuid?.payload));
await p.goto(`${APP}/postcosecha`, { waitUntil: 'networkidle' });
await t(2500);
const txt6 = (await lista().allInnerTexts()).join(' | ').replace(/\n/g, ' ');
ok('14 con red quedan los definitivos 2320126 y 2370126', txt6.includes('2320126') && txt6.includes('2370126') &&
  !/provisional/i.test(txt6), txt6);
const c2 = await conteo();
ok('15 la partida rechazada arrastra a su etapa: nada queda pendiente', c2.pendientes === 0 && c2.rechazados === 2,
  JSON.stringify(c2));
await p.goto(`${APP}/registros?vista=enviados`, { waitUntil: 'networkidle' });
await t(2000);
const reg2 = (await p.locator('app-registros ion-content').innerText()).replace(/\n/g, ' ');
ok('16 la etapa dice por que se rechazo', reg2.includes('la partida de este registro fue rechazada'), reg2.slice(0, 300));

// 9. El caso reportado: una partida con numero dado ANTES de v0.1.65 lo tenia
// solo en la cola (meta), no en el espejo, y sin red se perdia.
await p.goto(`${APP}/postcosecha`, { waitUntil: 'networkidle' });
await t(2500);
await p.evaluate(async () => {
  const db = await window['__lagricontrol'].sync.database.abrir();
  await db.run(`UPDATE pc_proceso_local SET lot_code = NULL;`, []);
});
await modo('pc_caido');
await p.goto(`${APP}/postcosecha`, { waitUntil: 'networkidle' });
await t(2500);
const txt7 = (await lista().allInnerTexts()).join(' | ').replace(/\n/g, ' ');
ok('17 sin red, el numero de una partida con ACK viejo se recupera de la cola',
  txt7.includes('2290226') && txt7.includes('2320126') && txt7.includes('2370126'), txt7);
ok('18 sin red tambien se ve la partida del otro equipo (lista guardada)', txt7.includes('2290126'), txt7);

// 10. Una partida que el servidor ya no tiene (base restaurada): se reenvia.
await modo('ok');
await fetch(`${MOCK}/mock/olvidar_partida?lot_code=2320126`);
await p.goto(`${APP}/postcosecha`, { waitUntil: 'networkidle' });
await t(3000);
const huerfana = lista().filter({ hasText: 'No está en el servidor' });
ok('19 la partida que el servidor no tiene se marca', (await huerfana.count()) === 1,
  (await lista().allInnerTexts()).join(' | ').replace(/\n/g, ' '));
await huerfana.first().click();
await t(1200);
await p.locator(`${raiz} ion-button.reenviar`).click();
await t(5000);
await p.goto(`${APP}/postcosecha`, { waitUntil: 'networkidle' });
await t(2500);
const txt8 = (await lista().allInnerTexts()).join(' | ').replace(/\n/g, ' ');
ok('20 reenviada, recibe su numero y deja de estar marcada',
  txt8.includes('2320126') && !txt8.includes('No está en el servidor'), txt8);
const c3 = await conteo();
ok('21 nada quedo pendiente tras el reenvio', c3.pendientes === 0, JSON.stringify(c3));

ok('22 sin errores de JavaScript', errs.length === 0, errs.join(' | ').slice(0, 200));
await browser.close();
console.log(fallos === 0 ? '\nTODO OK' : `\n${fallos} FALLO(S)`);
process.exit(fallos === 0 ? 0 : 1);
