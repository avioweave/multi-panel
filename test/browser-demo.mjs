// Browser smoke test for the demo page (headless Chromium via Playwright).
//   python3 -m http.server 8765 &   then   node test/browser-demo.mjs http://127.0.0.1:8765/ [out-dir]
// Clicks the pictures with the real mouse, so every input goes through the library exactly like a real panel's
// reports would (mock HID device -> MultiPanel -> events -> pretend autopilot -> setDisplay -> feature report).
// Prints a pass/fail count and exits non-zero on any failure.
// require() honors NODE_PATH (ESM imports don't), so a shared Playwright install works: NODE_PATH=... node ...
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');

const base = process.argv[2] || 'http://127.0.0.1:8765/';
const out = process.argv[3] || '.';
let pass = 0, fail = 0;
const check = (name, ok, info = '') => { if (ok) pass++; else fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${info ? '  ' + info : ''}`); };

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1100, height: 1300 } });
const errors = [];
page.on('pageerror', (e) => errors.push(String(e)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });

// mouse helpers: picture coordinates -> page coordinates of a given canvas
async function point(selector, kind, name) {
  return page.evaluate(async ([selector, kind, name]) => {
    const { controlPoint, PICTURE_W, PICTURE_H } = await import('./demo/picture.js');
    const [x, y] = controlPoint(kind, name);
    document.querySelector(selector).scrollIntoView({ block: 'center' });
    const r = document.querySelector(selector).getBoundingClientRect();
    return [r.left + x * r.width / PICTURE_W, r.top + y * r.height / PICTURE_H];
  }, [selector, kind, name]);
}
async function click(selector, kind, name, holdMs = 0) {
  const [x, y] = await point(selector, kind, name);
  await page.mouse.move(x, y); await page.mouse.down();
  if (holdMs) await page.waitForTimeout(holdMs);
  await page.mouse.up();
}
const wait = (ms = 250) => page.waitForTimeout(ms);

// ---- 1. no panel: the pretend preview panel works by itself
await page.goto(base);
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
const ui = await page.evaluate(() => ({ connect: !document.getElementById('connectBox').hidden, preview: !document.getElementById('previewBox').hidden }));
check('preview panel visible without hardware', ui.preview);
check('Connect shown (Chromium has WebHID on localhost)', ui.connect);
for (let i = 0; i < 3; i++) await click('#preview', 'knob', +1);
await click('#preview', 'button', 'AP');
await click('#preview', 'button', 'ALT');
await wait();
let s = await page.evaluate(() => ({ alt: demo.ap.selected.ALT, lights: demo.ap.lights, shown: demo.preview.shown, mock: demo.previewBus.panels[0].shown }));
check('knob clicks raise selected ALT to 5300', s.alt === 5300, String(s.alt));
check('preview display shows 5300 over 700', s.shown?.top === ' 5300' && s.shown?.bottom === '  700', JSON.stringify(s.shown));
check('AP and ALT lights on', s.lights.AP && s.lights.ALT && s.shown?.leds.AP && s.shown?.leds.ALT);
check('page mirror = bytes the pretend panel received', JSON.stringify(s.shown) === JSON.stringify(s.mock));
// the picture really lights the AP button LED (green) and a digit segment (red)
const px = await page.evaluate(() => {
  const ctx = document.getElementById('preview').getContext('2d');
  const led = ctx.getImageData(40 + 28, 238 + 10, 1, 1).data;          // AP light, see picture.js BUTTON
  const nav = ctx.getImageData(40 + 2 * 70 + 28, 238 + 10, 1, 1).data; // NAV light (off)
  return { led: [...led], nav: [...nav] };
});
check('AP light drawn green, NAV dark', px.led[1] > 200 && px.nav[1] < 80, JSON.stringify(px));
await click('#preview', 'mode', 'HDG');
for (let i = 0; i < 2; i++) await click('#preview', 'knob', -1);
await wait();
s = await page.evaluate(() => ({ hdg: demo.ap.selected.HDG, shown: demo.preview.shown }));
check('HDG knob wraps 360 -> 358, display "  358" with blank bottom row', s.hdg === 358 && s.shown?.top === '  358' && s.shown?.bottom === '     ', JSON.stringify(s));
await page.screenshot({ path: `${out}/demo-preview.png`, fullPage: true });

// ---- 2. ?mock=1: two pretend panels through Connect, each with its own selector
await page.goto(base + '?mock=1');
await page.waitForFunction(() => window.demo, null, { timeout: 30000 });
await page.click('#connect'); await page.click('#connect');
await page.waitForFunction(() => document.querySelectorAll('#panelList .card').length === 2, null, { timeout: 10000 });
check('two panel cards after two Connect clicks', true);
check('preview hidden once panels are connected', await page.evaluate(() => document.getElementById('previewBox').hidden));
const c1 = '#panelList .card:nth-child(1) canvas', c2 = '#panelList .card:nth-child(2) canvas';
await wait();
s = await page.evaluate(() => demo.panels.panels.map((p) => ({ mode: p.mode, shown: p.shown })));
check('selector read on connect: both show ALT without a touch', s.every((p) => p.mode === 'ALT' && p.shown?.top === ' 5000'), JSON.stringify(s));
await click(c1, 'mode', 'IAS');
for (let i = 0; i < 5; i++) await click(c1, 'knob', +1);
await click(c2, 'mode', 'VS');
for (let i = 0; i < 4; i++) await click(c2, 'knob', -1);
await click(c2, 'button', 'HDG');
await click(c2, 'autothrottle');
await click(c2, 'flaps', 'down', 150);
await click(c2, 'flaps', 'down', 150);
await click(c1, 'trim', +1); await click(c1, 'trim', +1); await click(c1, 'trim', -1);
await wait(400);
s = await page.evaluate(() => ({
  ap: { ias: demo.ap.selected.IAS, vs: demo.ap.selected.VS, lights: demo.ap.lights, at: demo.ap.autoThrottle, flaps: demo.ap.flaps, trim: demo.ap.trim },
  shown: demo.panels.panels.map((p) => p.shown), mock: demo.bus.panels.map((m) => m.shown), modes: demo.panels.panels.map((p) => p.mode),
}));
check('panel 1 on IAS, panel 2 on VS', s.modes[0] === 'IAS' && s.modes[1] === 'VS', JSON.stringify(s.modes));
check('IAS 110 -> 115 from panel 1', s.ap.ias === 115);
check('VS 700 -> 300 from panel 2', s.ap.vs === 300);
check('panel 1 shows "  115" with blank bottom row', s.mock[0]?.top === '  115' && s.mock[0]?.bottom === '     ', JSON.stringify(s.mock[0]));
check('panel 2 shows ALT over VS " 5000" / "  300"', s.mock[1]?.top === ' 5000' && s.mock[1]?.bottom === '  300', JSON.stringify(s.mock[1]));
check('HDG light on both panels', s.mock.every((m) => m.leds.HDG) && !s.mock[0].leds.AP);
check('auto throttle armed, flaps 2 notches, trim +1', s.ap.at === true && s.ap.flaps === 2 && s.ap.trim === 1, JSON.stringify(s.ap));
check('each page mirror = its panel\'s received bytes', JSON.stringify(s.shown) === JSON.stringify(s.mock));
// minus sign on the bottom row
await click(c2, 'mode', 'VS');
for (let i = 0; i < 6; i++) await click(c2, 'knob', -1);
await wait();
s = await page.evaluate(() => demo.bus.panels[1].shown);
check('negative VS shows " -300" on the bottom row', s?.bottom === ' -300', JSON.stringify(s));
await page.click('#panelList .card:nth-child(2) .identify');
await wait();
s = await page.evaluate(() => demo.bus.panels[1].shown);
check('Identify shows "    2" and every light', s?.top === '    2' && Object.values(s.leds).every(Boolean), JSON.stringify(s));
await page.screenshot({ path: `${out}/demo-mock.png`, fullPage: true });
await page.click('#panelList .card:nth-child(1) .forget');
await wait();
check('Disconnect & forget removes the card', await page.evaluate(() => document.querySelectorAll('#panelList .card').length === 1));

check('no page errors', errors.length === 0, errors.join(' | '));
console.log(`\nbrowser demo: ${pass} passed, ${fail} failed`);
await browser.close();
process.exit(fail ? 1 : 0);
