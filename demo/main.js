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
  panel.addEventListener('autothrottle', (e) => { panel.userData.autoThrottle = null; setAutoThrottle(ap, e.detail.armed); log(`${label}: auto throttle ${e.detail.armed ? 'ARM' : 'OFF'}`); });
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
    toggleAutoThrottle: () => { setAutoThrottle(ap, !ap.autoThrottle); panel.userData.autoThrottle = ap.autoThrottle; log(`${label}: auto throttle ${ap.autoThrottle ? 'ARM' : 'OFF'} (on screen)`); },
    press: (n) => { pressButton(ap, n); log(`${label}: ${n} pressed (on screen)`); }, release: () => {},
    flaps: (pos) => { moveFlaps(ap, pos); panel.userData.flaps = pos === 'center' ? null : pos; if (pos !== 'center') log(`${label}: flaps lever ${pos} (on screen)`); },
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


// ---------------------------------------------------------------- display lab: send any 12 bytes, see what lights
// The public sources only describe digit codes (0-9, 0x0E minus, 0x0F blank), not single segments. This lab lets a
// tester send any value to any byte, or sweep one byte through 00-FF, and see what their own panel does.
// Turn HIDDevice.collections into plain lines: one per message, with its id, direction and size.
function describeDevice(dev) {
  if (!dev) return 'No device behind this picture (the on-screen panel is pretend). Open the lab on a connected real panel.';
  const hex = (n, w = 4) => '0x' + (n ?? 0).toString(16).padStart(w, '0');
  const lines = [`${dev.productName || 'panel'}  vendor ${hex(dev.vendorId)} product ${hex(dev.productId)}`];
  const walk = (cols, depth) => {
    for (const c of cols || []) {
      const pad = '  '.repeat(depth);
      lines.push(`${pad}collection: usage page ${hex(c.usagePage)}, usage ${hex(c.usage)}`);
      for (const [kind, list] of [['in (panel -> computer)', c.inputReports], ['out (computer -> panel)', c.outputReports], ['feature (both ways)', c.featureReports]]) {
        for (const r of list || []) {
          const bits = (r.items || []).reduce((n, it) => n + (it.reportSize || 0) * (it.reportCount || 0), 0);
          lines.push(`${pad}  ${kind}: report id ${r.reportId || 0}, ${bits / 8} bytes`);
          // each item: how many fields of how many bits, whether it is padding (constant), and what it is for (usage)
          let at = 0;
          for (const it of r.items || []) {
            const n = (it.reportSize || 0) * (it.reportCount || 0);
            const use = it.isRange || it.usageMinimum !== undefined && it.usages?.length === 0
              ? `usages ${hex(it.usageMinimum, 8)}-${hex(it.usageMaximum, 8)}`
              : it.usages?.length ? `usages ${it.usages.slice(0, 8).map((u) => hex(u, 8)).join(' ')}${it.usages.length > 8 ? ' ...' : ''}` : 'no usage';
            lines.push(`${pad}    bits ${at}-${at + n - 1}: ${it.reportCount}x${it.reportSize} bits, ${it.isConstant ? 'PADDING (constant)' : 'data'}, ${use}`);
            at += n;
          }
        }
      }
      walk(c.children, depth + 1);
    }
  };
  walk(dev.collections, 0);
  if (lines.length === 1) lines.push('The browser gave no description for this device.');
  return lines.join('\n');
}

const BYTE_NAMES = ['top 1', 'top 2', 'top 3', 'top 4', 'top 5', 'bottom 1', 'bottom 2', 'bottom 3', 'bottom 4', 'bottom 5', 'lights', 'spare'];
function addLab(container, panel, label) {
  const box = document.createElement('details');
  box.className = 'lab';
  box.innerHTML = `<summary>Display lab: send raw bytes (find out what each value lights)</summary>
    <p class="hint">Digit bytes show their last hex digit when it is 0-9 (seen on hardware), 0E a minus, 0F blank.
      Anything else is undocumented: try it and note what you see. The picture shows the value sent under each digit.
      "Back to autopilot" returns the panel to normal.</p>
    <fieldset class="group"><legend>Send these bytes</legend>
      <div class="byterow top"></div><div class="byterow bottom"></div><div class="byterow other"></div>
      <p><button type="button" class="send">Send these bytes</button>
         <button type="button" class="off" title="Digits 0F (blank), lights 00, spare 00: the whole display goes dark">All off (reset)</button>
         <button type="button" class="stop">Back to autopilot</button></p>
    </fieldset>
    <fieldset class="group"><legend>Step one byte</legend>
      <p>Byte <select class="which"></select>
         from <input type="text" class="lo" size="2" maxlength="2" value="00" title="lowest value to step through (hex)">
         to <input type="text" class="hi" size="2" maxlength="2" value="ff" title="highest value to step through (hex)">
         <span class="hint">Auto steps once a second; Prev/Next step by hand (left/right arrow keys too, space = Auto/Pause).
         Steps wrap around inside the range.</span></p>
      <p class="stepper"><button type="button" class="prev" title="One value down (left arrow)">◀ Prev</button>
         <span class="now">--</span>
         <button type="button" class="next" title="One value up (right arrow)">Next ▶</button>
         <button type="button" class="auto">▶ Auto</button></p>
    </fieldset>
    <fieldset class="group"><legend>What the panel accepts</legend>
      <p class="hint">When the browser connects, the panel describes every message it can send and receive, and how
        many bytes each holds (its "report descriptor"). If it lists only one 12-byte display message, there is no
        hidden mode to find. "Read back" asks the panel for its display message, to see whether it remembers it.</p>
      <p><button type="button" class="describe">Ask the panel</button>
         <button type="button" class="readback">Read back</button></p>
      <pre class="described"></pre>
    </fieldset>`;
  const rowFor = (i) => (i < 5 ? '.top' : i < 10 ? '.bottom' : '.other');
  const inputs = BYTE_NAMES.map((name, i) => {
    const l = document.createElement('label');
    l.innerHTML = `${name}<input type="text" size="2" maxlength="2" value="${i < 10 ? '0f' : '00'}">`;
    box.querySelector(rowFor(i)).append(l);
    box.querySelector('.which').append(new Option(name, i));
    return l.querySelector('input');
  });
  const read = () => inputs.map((el) => parseInt(el.value, 16) & 0xff || 0);
  const which = () => Number(box.querySelector('.which').value);
  const autoBtn = box.querySelector('.auto');
  let timer = null;
  const send = (bytes) => { panel.sendRaw(bytes); panel.userData.raw = Uint8Array.from(bytes); };
  const show = () => { const i = which(), v = read()[i], [lo, hi] = range(), h = (x) => x.toString(16).padStart(2, '0'); box.querySelector('.now').textContent = `${BYTE_NAMES[i]} = ${h(v)} (${v}) · ${h(lo)}-${h(hi)}${timer ? '' : ' · paused'}`; };
  // the from/to range (hex); swapped if entered backwards
  const hex = (sel, dflt) => { const v = parseInt(box.querySelector(sel).value, 16); return Number.isFinite(v) ? v & 0xff : dflt; };
  const range = () => { const a = hex('.lo', 0), b = hex('.hi', 255); return a <= b ? [a, b] : [b, a]; };
  // step the chosen byte by +1 / -1 inside the range (wrapping from the top back to the bottom) and send
  const step = (d) => {
    const i = which(), [lo, hi] = range(), n = hi - lo + 1, cur = read()[i];
    const next = cur < lo || cur > hi ? (d > 0 ? lo : hi) : lo + ((cur - lo + d + n) % n);
    inputs[i].value = next.toString(16).padStart(2, '0'); send(read()); show();
  };
  const pause = () => { clearInterval(timer); timer = null; autoBtn.textContent = '▶ Auto'; show(); };
  const auto = () => { clearInterval(timer); timer = setInterval(() => step(1), 1000); autoBtn.textContent = '⏸ Pause'; send(read()); show(); };
  box.querySelector('.send').onclick = () => { pause(); send(read()); show(); log(`${label}: raw ${read().map((b) => b.toString(16).padStart(2, '0')).join(' ')}`); };
  autoBtn.onclick = () => (timer ? pause() : auto());
  box.querySelector('.prev').onclick = () => { pause(); step(-1); };
  box.querySelector('.next').onclick = () => { pause(); step(1); };
  box.querySelector('.which').onchange = () => { pause(); };
  document.addEventListener('keydown', (e) => {
    if (!box.open || ['INPUT', 'SELECT', 'BUTTON', 'TEXTAREA'].includes(e.target.tagName)) return;
    if (e.key === 'ArrowLeft') { pause(); step(-1); e.preventDefault(); }
    if (e.key === 'ArrowRight') { pause(); step(1); e.preventDefault(); }
    if (e.key === ' ') { timer ? pause() : auto(); e.preventDefault(); }
  });
  // the lab's starting values: every digit blank, no lights, spare 0 (seen on hardware: the letters go dark too)
  box.querySelector('.off').onclick = () => { pause(); inputs.forEach((el, i) => { el.value = i < 10 ? '0f' : '00'; }); send(read()); show(); log(`${label}: all off`); };
  // the report descriptor, as Chrome hands it to the page (HIDDevice.collections)
  const out = box.querySelector('.described');
  box.querySelector('.describe').onclick = () => { out.textContent = describeDevice(panel.hidDevice); };
  box.querySelector('.readback').onclick = async () => {
    const dev = panel.hidDevice;
    if (!dev?.receiveFeatureReport) { out.textContent = 'This panel cannot be asked (not a real panel, or the browser has no receiveFeatureReport).'; return; }
    try {
      const v = await dev.receiveFeatureReport(0);
      const bytes = Array.from(new Uint8Array(v.buffer, v.byteOffset, v.byteLength), (b) => b.toString(16).padStart(2, '0'));
      out.textContent = `Read back ${bytes.length} bytes: ${bytes.join(' ')}`;
      log(`${label}: read back ${bytes.join(' ')}`);
    } catch (err) { out.textContent = `The panel refused to read back: ${err.message}`; }
  };
  box.querySelector('.stop').onclick = () => { pause(); panel.stopRaw(); panel.userData.raw = null; box.querySelector('.now').textContent = '--'; log(`${label}: back to autopilot`); };
  container.append(box);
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
  addLab(card, panel, panel.id);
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
addLab($('previewBox'), preview, 'preview');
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
    drawPicture(p.userData.ctx, { state: { ...p.state, mode: modeOf(p), autoThrottle: p.userData.autoThrottle ?? p.state.autoThrottle, flaps: p.userData.flaps ?? p.state.flaps }, shown: p.shown, trimTurns: p.userData.trimTurns, raw: p.userData.raw });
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
