// main.js - the demo page: a tiny pretend autopilot driven by one or more multi panels.
//
//   index.html            real panels (Chrome / Edge): click Connect panel, pick the panel
//   index.html?mock=1     two pretend panels (add &panels=4 for four): click Connect panel once per panel, then
//                         click the pictures to work their switches
// Without any panel the page shows a pretend panel ("preview") you can click, so it works everywhere.
import { MultiPanels, createMockMultiPanels } from '../src/index.js';
import { createAutopilot, turnKnob, pressButton, setAutoThrottle, moveFlaps, turnTrim, displayFor, step } from './autopilot.js';
import { drawPicture, hitTest, nearestMode, GEOMETRY, PICTURE_W, PICTURE_H } from './picture.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const mockCount = params.has('mock') ? Math.max(1, Math.min(8, Number(params.get('panels')) || 2)) : 0;
const bus = mockCount ? createMockMultiPanels(mockCount) : null;
const panels = new MultiPanels(bus ? { hid: bus.hid } : {});
const ap = createAutopilot();
const canUseHid = !!bus || (MultiPanels.support().hid && MultiPanels.support().secure);

// ---------------------------------------------------------------- what the panel controls do
function wire(panel, label) {
  panel.userData.trimTurns = 0;
  panel.addEventListener('mode', (e) => { panel.userData.mode = e.detail.mode; log(`${label}: selector → ${e.detail.mode}`); });
  panel.addEventListener('knob', (e) => { turnKnob(ap, modeOf(panel), e.detail.delta); log(`${label}: knob ${e.detail.delta > 0 ? '+1 (clockwise)' : '-1'}${modeOf(panel) ? '' : ' (turn the selector once first)'}`); });
  panel.addEventListener('button', (e) => { if (e.detail.pressed) { pressButton(ap, e.detail.control); } log(`${label}: ${e.detail.control} ${e.detail.pressed ? 'pressed' : 'released'}`); });
  panel.addEventListener('autothrottle', (e) => { setAutoThrottle(ap, e.detail.armed); log(`${label}: auto throttle ${e.detail.armed ? 'ARM' : 'OFF'}`); });
  panel.addEventListener('flaps', (e) => { moveFlaps(ap, e.detail.position); log(`${label}: flaps lever ${e.detail.position}`); });
  panel.addEventListener('trim', (e) => { turnTrim(ap, e.detail.delta); panel.userData.trimTurns += e.detail.delta; log(`${label}: trim ${e.detail.delta > 0 ? 'nose up' : 'nose down'}`); });
  panel.addEventListener('error', (e) => log(`${label}: ⚠ ${e.detail.message}`));
}

// The selector position the page uses: the panel's own report, or the last one picked on the picture.
const modeOf = (p) => p.userData.mode ?? p.mode;

// What a click or drag on a picture does. A pretend panel gets its switches worked (the library then reports them
// like real hardware). A real panel can't be moved from the page, so its picture drives the pretend autopilot
// directly, the same as if you had used the hardware.
function mockControls(mock) {
  return {
    setMode: (m) => mock.setMode(m), turn: (d) => mock.turn(d), trim: (d) => mock.trim(d),
    toggleAutoThrottle: () => mock.autoThrottle(!(mock.bytes[1] & 0x80)),
    press: (n) => mock.press(n), release: (n) => mock.release(n), flaps: (pos) => mock.flaps(pos),
  };
}
function pageControls(panel, label) {
  return {
    setMode: (m) => { if (modeOf(panel) !== m) { panel.userData.mode = m; log(`${label}: selector → ${m} (on screen)`); } },
    turn: (d) => { turnKnob(ap, modeOf(panel), d); log(`${label}: knob ${d > 0 ? '+1 (clockwise)' : '-1'} (on screen)`); },
    trim: (d) => { turnTrim(ap, d); panel.userData.trimTurns += d; log(`${label}: trim ${d > 0 ? 'nose up' : 'nose down'} (on screen)`); },
    toggleAutoThrottle: () => { setAutoThrottle(ap, !ap.autoThrottle); log(`${label}: auto throttle ${ap.autoThrottle ? 'ARM' : 'OFF'} (on screen)`); },
    press: (n) => { pressButton(ap, n); log(`${label}: ${n} pressed (on screen)`); }, release: () => {},
    flaps: (pos) => { moveFlaps(ap, pos); if (pos !== 'center') log(`${label}: flaps lever ${pos} (on screen)`); },
  };
}

// Click, or drag: drag around the selector to turn it, around the knob to turn it, up/down on the trim wheel.
function clickable(canvas, controls) {
  let held = null, drag = null;
  canvas.style.touchAction = 'none';
  const pos = (e) => { const r = canvas.getBoundingClientRect(); return [(e.clientX - r.left) * PICTURE_W / r.width, (e.clientY - r.top) * PICTURE_H / r.height]; };
  const knobAngle = (x, y) => Math.atan2(y - GEOMETRY.knob.y, x - GEOMETRY.knob.x) * 180 / Math.PI;
  canvas.addEventListener('pointerdown', (e) => {
    const [x, y] = pos(e);
    const hit = hitTest(x, y);
    if (!hit) return;
    canvas.setPointerCapture?.(e.pointerId);
    if (hit.kind === 'mode') { controls.setMode(hit.mode); drag = { kind: 'selector' }; }
    if (hit.kind === 'selector') drag = { kind: 'selector' };
    if (hit.kind === 'knob') { controls.turn(hit.delta); drag = { kind: 'knob', last: knobAngle(x, y), acc: 0, moved: false }; }
    if (hit.kind === 'trim') { controls.trim(hit.delta); drag = { kind: 'trim', lastY: y }; }
    if (hit.kind === 'autothrottle') controls.toggleAutoThrottle();
    if (hit.kind === 'button') { controls.press(hit.name); held = () => controls.release(hit.name); }
    if (hit.kind === 'flaps') { controls.flaps(hit.position); held = () => controls.flaps('center'); }   // spring-loaded
  });
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const [x, y] = pos(e);
    if (drag.kind === 'selector') controls.setMode(nearestMode(x, y));
    if (drag.kind === 'knob') {
      const a = knobAngle(x, y);
      drag.acc += ((a - drag.last + 540) % 360) - 180; drag.last = a;
      while (drag.acc >= 20) { controls.turn(1); drag.acc -= 20; }        // one click per 20 degrees, clockwise = +1
      while (drag.acc <= -20) { controls.turn(-1); drag.acc += 20; }
    }
    if (drag.kind === 'trim') {
      while (y - drag.lastY >= 12) { controls.trim(1); drag.lastY += 12; }   // drag down = nose up, like the wheel
      while (drag.lastY - y >= 12) { controls.trim(-1); drag.lastY -= 12; }
    }
  });
  const letGo = () => { if (held) { held(); held = null; } drag = null; };
  canvas.addEventListener('pointerup', letGo);
  canvas.addEventListener('pointercancel', letGo);
}

// ---------------------------------------------------------------- one card per connected panel
panels.addEventListener('connect', (e) => {
  const panel = e.detail.panel;
  const mock = bus?.panels.find((m) => m.hidDevice === panel.hidDevice);
  const card = document.createElement('div');
  card.className = 'card';
  card.innerHTML = `<h3></h3> <button type="button" class="identify" title="Shows this panel's number on its own display for 3 seconds">Identify</button>
    <button type="button" class="forget" title="Disconnect this panel and make the browser forget it">Disconnect &amp; forget</button>
    <p class="hint"></p><canvas width="${PICTURE_W}" height="${PICTURE_H}"></canvas>`;
  card.querySelector('h3').textContent = `Multi panel “${panel.id}”${mock ? ' (pretend)' : ''}`;
  card.querySelector('.identify').onclick = () => panel.identify();
  card.querySelector('.forget').onclick = () => panels.forget(panel).catch((err) => log('⚠ ' + err.message));
  panel.userData.card = card;
  panel.userData.ctx = card.querySelector('canvas').getContext('2d');
  wire(panel, panel.id);
  clickable(card.querySelector('canvas'), mock ? mockControls(mock) : pageControls(panel, panel.id));
  $('panelList').append(card);
  $('previewBox').hidden = true;                 // real (or pretend) panels replace the preview
  log(`${panel.id} connected`);
});
panels.addEventListener('disconnect', (e) => {
  e.detail.panel.userData.card?.remove();
  $('previewBox').hidden = panels.panels.length > 0;
  log(`${e.detail.panel.id} disconnected`);
});
panels.addEventListener('error', (e) => log('⚠ ' + e.detail.message));

// ---------------------------------------------------------------- the preview: a pretend panel for everyone
const previewBus = createMockMultiPanels(1);
const previewPanels = new MultiPanels({ hid: previewBus.hid });
const preview = await previewPanels.connect();
wire(preview, 'preview');
preview.userData.ctx = $('preview').getContext('2d');
clickable($('preview'), mockControls(previewBus.panels[0]));
previewBus.panels[0].setMode('ALT');

// ---------------------------------------------------------------- buttons on the page
$('connectBox').hidden = !canUseHid;
$('noHid').hidden = canUseHid;
$('connect').onclick = async () => {
  try { await panels.connect(); } catch (err) { if (err.name !== 'NotFoundError') log('⚠ ' + err.message); }
};
$('forgetAll').onclick = () => panels.forgetAll().then(() => log('All panels disconnected and forgotten.')).catch((err) => log('⚠ ' + err.message));
if (canUseHid) panels.reconnect();               // panels allowed on an earlier visit come back with no click

// ---------------------------------------------------------------- 10 times a second: fly, show, draw
function tick() {
  step(ap, 0.1);
  const all = [...panels.panels, ...($('previewBox').hidden ? [] : [preview])];
  for (const p of all) {
    const d = displayFor(ap, modeOf(p));
    p.setDisplay(d.top, d.bottom);               // unchanged values are not sent again, so this is cheap
    p.setLeds(ap.lights);
    drawPicture(p.userData.ctx, { state: { ...p.state, mode: modeOf(p) }, shown: p.shown, trimTurns: p.userData.trimTurns });
    const hint = p.userData.card?.querySelector('.hint');
    if (hint) hint.textContent = modeOf(p) ? `Selector on ${modeOf(p)}. You can also click or drag the picture.` : 'Turn the mode selector once so the page knows where it points (the panel only reports changes).';
  }
  const pl = ap.plane, s = ap.selected;
  $('readout').textContent = `Airplane: ${Math.round(pl.alt).toLocaleString('en-US')} ft · ${Math.round(pl.vs)} ft/min · ${Math.round(pl.ias)} kt · heading ${String(Math.round(pl.hdg)).padStart(3, '0')}°` +
    `  |  Selected: ALT ${s.ALT} · VS ${s.VS} · IAS ${s.IAS} · HDG ${String(s.HDG).padStart(3, '0')} · CRS ${String(s.CRS).padStart(3, '0')}` +
    `  |  Auto throttle ${ap.autoThrottle ? 'ARM' : 'OFF'} · flaps ${ap.flaps} · trim ${ap.trim > 0 ? '+' : ''}${ap.trim}`;
}
setInterval(tick, 100);
tick();

function log(text) {
  const logList = $('log');
  const li = document.createElement('li'); li.textContent = text;
  logList.prepend(li);
  while (logList.children.length > 14) logList.lastChild.remove();
}

// for tests and the browser console
window.demo = { ap, panels, bus, preview, previewBus, tick };
