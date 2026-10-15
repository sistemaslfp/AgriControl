/**
 * Aviso "Hay modificaciones en los maestros" (v0.1.60).
 *
 *  - al abrir la app se compara GET /v4/catalogos_version con la version de
 *    la ultima descarga;
 *  - si difieren: banner en el menu y punto en Actualizar Maestros;
 *  - actualizar los quita, y no vuelven al reabrir;
 *  - sin servidor no se avisa nada.
 *
 * Requiere: build de desarrollo servido en :8099 y mock-v4.mjs en :8098.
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
const banner = () => p.locator('app-menu .aviso-maestros');
const punto = () => p.locator('app-menu .punto-maestros');
const abrirMenu = async () => {
  await p.goto(`${APP}/menu`, { waitUntil: 'networkidle' });
  await t(2500);
};

await modo('ok');
await p.goto(`${APP}/configuracion`, { waitUntil: 'networkidle' });
await t(2500);
await p.locator('ion-input[placeholder="https://servidor.com/v4"] input').fill(`${MOCK}/v4`);
await p.locator('ion-input[placeholder="TABLET-BELLITA-02"] input').fill('tablet-e2e');
await p.getByText('Guardar', { exact: true }).click();
await t(1800);

await abrirMenu();
ok('01 sin catalogos descargados no aparece el aviso de maestros', (await banner().count()) === 0);
await p.locator('button.celda', { hasText: 'Actualizar Maestros' }).click();
await t(2500);
await abrirMenu();
ok('02 con la misma version no hay aviso ni punto',
  (await banner().count()) === 0 && (await punto().count()) === 0);

await modo('maestros_nuevos');
await abrirMenu();
ok('03 con otra version en el servidor aparece el banner',
  (await banner().count()) === 1 && (await banner().innerText()).includes('Hay modificaciones'),
  (await banner().count()) ? (await banner().innerText()).replace(/\n/g, ' ') : '');
ok('04 y el punto en Actualizar Maestros',
  (await p.locator('button.celda', { hasText: 'Actualizar Maestros' }).locator('.punto-maestros').count()) === 1);

await banner().locator('ion-button').click();
await t(2500);
ok('05 actualizar desde el banner quita banner y punto',
  (await banner().count()) === 0 && (await punto().count()) === 0);
await abrirMenu();
ok('06 al reabrir no vuelve', (await banner().count()) === 0 && (await punto().count()) === 0);

await modo('catalogos_caido');
await abrirMenu();
ok('07 sin respuesta valida del servidor no avisa', (await banner().count()) === 0);

ok('08 sin errores de JavaScript', errs.length === 0, errs.join(' | ').slice(0, 200));
await browser.close();
console.log(fallos === 0 ? '\nTODO OK' : `\n${fallos} FALLO(S)`);
process.exit(fallos === 0 ? 0 : 1);
