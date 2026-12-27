// Run with:  node --test test/
// Everything here runs against the mock panel (src/mock.js); no hardware or browser needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  MultiPanels, createMockMultiPanels, decodeInput, inputValue, encodeRow, buildReport, decodeReport, toHex,
  INPUTS, MODES, BUTTONS, LEDS, BLANK, MINUS,
} from '../src/index.js';

const settle = (ms = 5) => new Promise((r) => setTimeout(r, ms));
const report = (byte, mask) => { const u8 = new Uint8Array(3); u8[byte] = mask; return u8; };

// ---- the input bit table from the sources (fpanels README, saitek-plugin-xplane panel_info.txt, SaitekBridge)
test('every input bit decodes to the right control', () => {
  const expect = {
    MODE_ALT: [0, 0x01], MODE_VS: [0, 0x02], MODE_IAS: [0, 0x04], MODE_HDG: [0, 0x08], MODE_CRS: [0, 0x10],
    KNOB_CW: [0, 0x20], KNOB_CCW: [0, 0x40], AP: [0, 0x80],
    HDG: [1, 0x01], NAV: [1, 0x02], IAS: [1, 0x04], ALT: [1, 0x08], VS: [1, 0x10], APR: [1, 0x20], REV: [1, 0x40],
    AUTO_THROTTLE: [1, 0x80], FLAPS_UP: [2, 0x01], FLAPS_DOWN: [2, 0x02], TRIM_DOWN: [2, 0x04], TRIM_UP: [2, 0x08],
  };
  assert.deepEqual(INPUTS, expect);
  for (const m of MODES) assert.equal(decodeInput(report(...INPUTS['MODE_' + m])).mode, m);
  for (const b of BUTTONS) {
    const s = decodeInput(report(...INPUTS[b]));
    assert.deepEqual(Object.keys(s.buttons).filter((k) => s.buttons[k]), [b], b);
  }
  assert.equal(decodeInput(report(0, 0x20)).knobCW, true);
  assert.equal(decodeInput(report(0, 0x40)).knobCCW, true);
  assert.equal(decodeInput(report(1, 0x80)).autoThrottle, true);
  assert.equal(decodeInput(report(2, 0x01)).flaps, 'up');
  assert.equal(decodeInput(report(2, 0x02)).flaps, 'down');
  assert.equal(decodeInput(report(2, 0x00)).flaps, 'center');
  assert.equal(decodeInput(report(2, 0x04)).trimDown, true);
  assert.equal(decodeInput(report(2, 0x08)).trimUp, true);
  assert.equal(decodeInput(new Uint8Array([0, 0, 0])).mode, null);        // between two selector positions
  assert.equal(decodeInput(new Uint8Array([0x03, 0, 0])).mode, null);     // two bits at once: not trusted
  assert.equal(inputValue(new Uint8Array([0x01, 0x80, 0x02])), 0x028001);
  // all 24 bits: nothing unknown hides in the table (bits 4-7 of byte 2 are unused per the sources)
  const used = Object.values(INPUTS).reduce((n, [byte, mask]) => n | (mask << (8 * byte)), 0);
  assert.equal(used, 0x0fffff);
  // a 4-byte report (one source reads a trailing 0x00) decodes the same
  assert.equal(decodeInput(new Uint8Array([0x08, 0, 0, 0])).mode, 'HDG');
});

test('digits: numbers right-aligned, blanks, minus, errors for what cannot show', () => {
  assert.equal(BLANK, 0x0f); assert.equal(MINUS, 0x0e);
  assert.equal(toHex(encodeRow(12345)), '01 02 03 04 05');
  assert.equal(toHex(encodeRow(120)), '0f 0f 01 02 00');
  assert.equal(toHex(encodeRow(-700)), '0f 0e 07 00 00');
  assert.equal(toHex(encodeRow(-9999)), '0e 09 09 09 09');
  assert.equal(toHex(encodeRow('005')), '0f 0f 00 00 05');                // headings keep their leading zeros
  assert.equal(toHex(encodeRow('1 2')), '0f 0f 01 0f 02');
  assert.equal(toHex(encodeRow('')), '0f 0f 0f 0f 0f');
  assert.equal(toHex(encodeRow(null)), '0f 0f 0f 0f 0f');
  assert.equal(toHex(encodeRow('-----')), '0e 0e 0e 0e 0e');
  assert.equal(toHex(encodeRow(0)), '0f 0f 0f 0f 00');
  assert.equal(toHex(encodeRow(-0.2)), '0f 0f 0f 0f 00');                 // rounds to 0, no "-0"
  assert.equal(toHex(encodeRow(99.6)), '0f 0f 01 00 00');                 // rounds to 100
  assert.throws(() => encodeRow(123456), /does not fit/);
  assert.throws(() => encodeRow(-10000), /does not fit/);
  assert.throws(() => encodeRow('12.5'), /can't show "\."/);
  assert.throws(() => encodeRow('ABC'), /can't show "A"/);
});

test('feature report: 12 bytes = top row, bottom row, LED byte, spare 0', () => {
  assert.deepEqual(LEDS, { AP: 1, HDG: 2, NAV: 4, IAS: 8, ALT: 16, VS: 32, APR: 64, REV: 128 });
  const r = buildReport(5000, -700, { AP: true, ALT: true, REV: true });
  assert.equal(r.length, 12);
  assert.equal(toHex(r), '0f 05 00 00 00 0f 0e 07 00 00 91 00');
  for (const [name, bit] of Object.entries(LEDS)) assert.equal(buildReport('', '', { [name]: true })[10], bit, name);
  assert.equal(buildReport('', '', Object.fromEntries(Object.keys(LEDS).map((k) => [k, true])))[10], 0xff);
  assert.deepEqual(decodeReport(r), { top: ' 5000', bottom: ' -700', leds: { AP: true, HDG: false, NAV: false, IAS: false, ALT: true, VS: false, APR: false, REV: true } });
  // the other minus codes seen in the sources (0xDE fpanels, 0xEE another project) read back as minus too (bottom row)
  assert.equal(decodeReport(new Uint8Array([0, 0, 0, 0, 0, 0xde, 0xee, 1, 2, 0x0a, 0, 0])).bottom, '--12 ');
  // seen on hardware: on the bottom row any byte ending in E is a dash (0E, 1E, 2E), and 0x13 shows 3
  assert.equal(decodeReport(new Uint8Array([0, 0, 0, 0, 0, 0x1e, 0x13, 0x2e, 0, 0, 0, 0])).bottom, '-3-00');
  assert.equal(decodeReport(new Uint8Array([0x3e, 0x1e, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])).top, '  000');
  // seen on hardware: the minus only shows on the bottom row; 0x0E on the top row is blank
  assert.equal(decodeReport(new Uint8Array([0x0e, 1, 0, 0, 0, 0x0e, 1, 0, 0, 0, 0, 0])).top, ' 1000');
  assert.throws(() => buildReport(-50, 0), /top row can't show a minus/);
  assert.equal(toHex(buildReport(50, -50)).slice(0, 29), '0f 0f 0f 05 00 0f 0f 0e 05 00');
});

test('connect: one chooser pick = one complete panel; display and lights reach it', async () => {
  const bus = createMockMultiPanels(1);
  const panels = new MultiPanels({ hid: bus.hid });
  const seen = [];
  panels.addEventListener('connect', (e) => seen.push(e.detail.panel.id));
  const p = await panels.connect();
  assert.deepEqual(seen, ['panel 1']);
  assert.equal(p.connected, true);
  await p.settled();
  assert.deepEqual(bus.panels[0].shown, { top: '     ', bottom: '     ', leds: decodeReport(new Uint8Array(12)).leds });   // blanked on open
  assert.equal(bus.panels[0].reports[0].reportId, 0);
  p.setDisplay(12000, -1500); p.setLeds({ AP: true, HDG: true });
  await settle(); await p.settled();
  assert.equal(bus.panels[0].shown.top, '12000');
  assert.equal(bus.panels[0].shown.bottom, '-1500');
  assert.equal(bus.panels[0].shown.leds.AP, true);
  assert.equal(bus.panels[0].shown.leds.HDG, true);
  assert.equal(bus.panels[0].shown.leds.NAV, false);
  p.setLed('AP', false);
  await settle(); await p.settled();
  assert.equal(bus.panels[0].shown.leds.AP, false);
  assert.equal(bus.panels[0].shown.leds.HDG, true);                    // others keep their state
  assert.deepEqual(p.shown, bus.panels[0].shown);                      // page mirror = what the panel got
  p.clear();
  await settle(); await p.settled();
  assert.equal(toHex(bus.panels[0].reports.at(-1).bytes), '0f 0f 0f 0f 0f 0f 0f 0f 0f 0f 00 00');
  assert.throws(() => p.setDisplay('ABCDE'), /can't show/);            // errors come at once, not inside the queue
});

test('writes: one at a time, newest wins, identical reports skipped', async () => {
  const bus = createMockMultiPanels(1, { writeMs: 15 });
  const panels = new MultiPanels({ hid: bus.hid });
  const p = await panels.connect();
  await p.settled();
  const before = bus.panels[0].reports.length;
  for (let i = 1; i <= 50; i++) p.setDisplay(i * 10, i);              // 50 updates while USB is busy
  await settle(40); await p.settled(); await settle(40); await p.settled();
  const sent = bus.panels[0].reports.length - before;
  assert.ok(sent >= 1 && sent <= 3, `sent ${sent} reports for 50 updates`);
  assert.equal(bus.panels[0].shown.top, '  500');
  assert.equal(bus.panels[0].shown.bottom, '   50');
  const n = bus.panels[0].reports.length;
  for (let i = 0; i < 20; i++) p.setDisplay(500, 50);                 // same picture every frame: nothing sent
  await settle(40); await p.settled();
  assert.equal(bus.panels[0].reports.length, n);
});

test('the feature report length follows the HID descriptor, 12 if the browser does not say', async () => {
  const bus = createMockMultiPanels(1, { noDescriptor: true });
  const p = await new MultiPanels({ hid: bus.hid }).connect();
  await p.settled();
  assert.equal(p.featureBytes, 12);
  assert.equal(bus.panels[0].reports[0].bytes.length, 12);
});

test('events: selector, knob, buttons, ARM switch, flaps lever, trim wheel', async () => {
  const bus = createMockMultiPanels(1);
  const p = await new MultiPanels({ hid: bus.hid }).connect();
  const m = bus.panels[0];
  const log = [];
  for (const t of ['mode', 'knob', 'button', 'autothrottle', 'flaps', 'trim']) {
    p.addEventListener(t, (e) => { const { panel, ...d } = e.detail; assert.equal(panel, p); log.push([t, d]); });
  }
  assert.equal(p.mode, 'ALT');                                        // read from the panel on open (mock starts on ALT)
  m.setMode('HDG');
  assert.equal(p.mode, 'HDG');
  m.turn(+3); m.turn(-2);
  m.click('AP');
  m.press('REV');
  m.autoThrottle(true); m.autoThrottle(false);
  m.flaps('down'); m.flaps('center'); m.flaps('up'); m.flaps('center');
  m.trim(+2); m.trim(-1);
  m.release('REV');
  const count = (t, pred = () => true) => log.filter(([x, d]) => x === t && pred(d)).length;
  assert.equal(count('mode', (d) => d.mode === 'HDG'), 1);
  assert.equal(count('knob', (d) => d.delta === 1), 3);
  assert.equal(count('knob', (d) => d.delta === -1), 2);
  assert.deepEqual(log.filter(([t]) => t === 'button').map(([, d]) => `${d.control}:${d.pressed}`), ['AP:true', 'AP:false', 'REV:true', 'REV:false']);
  assert.deepEqual(log.filter(([t]) => t === 'autothrottle').map(([, d]) => d.armed), [true, false]);   // the starting state was read on open, before these listeners
  assert.deepEqual(log.filter(([t]) => t === 'flaps').map(([, d]) => d.position), ['down', 'center', 'up', 'center']);
  assert.deepEqual(log.filter(([t]) => t === 'trim').map(([, d]) => d.delta), [1, 1, -1]);
  // a held button repeats nothing; the selector is in every report and fires 'mode' only when it moves
  const modes = count('mode');
  m.press('NAV'); m.turn(1); m.release('NAV');
  assert.equal(count('mode'), modes);
  assert.equal(count('button', (d) => d.control === 'NAV'), 2);
  for (const mode of MODES) m.setMode(mode);
  assert.deepEqual(log.filter(([t]) => t === 'mode').map(([, d]) => d.mode), ['HDG', 'ALT', 'VS', 'IAS', 'HDG', 'CRS']);
  assert.equal(p.state.autoThrottle, false);
  assert.equal(p.state.flaps, 'center');
});

test('reverseKnob and reverseTrim swap the directions', async () => {
  const bus = createMockMultiPanels(1);
  const p = await new MultiPanels({ hid: bus.hid, reverseKnob: true, reverseTrim: true }).connect();
  const d = [];
  p.addEventListener('knob', (e) => d.push(['knob', e.detail.delta]));
  p.addEventListener('trim', (e) => d.push(['trim', e.detail.delta]));
  bus.panels[0].turn(1); bus.panels[0].trim(1);
  assert.deepEqual(d, [['knob', -1], ['trim', -1]]);
});

test('several panels at once: each its own number, display, lights and events', async () => {
  const bus = createMockMultiPanels(3);
  const panels = new MultiPanels({ hid: bus.hid });
  const a = await panels.connect(), b = await panels.connect(), c = await panels.connect();
  assert.deepEqual([a.id, b.id, c.id], ['panel 1', 'panel 2', 'panel 3']);
  a.setDisplay(1000, 500); a.setLed('AP', true);
  b.setDisplay(250); b.setLed('HDG', true);
  c.setDisplay('', '-----');
  await settle(); await Promise.all([a.settled(), b.settled(), c.settled()]);
  assert.deepEqual([bus.panels[0].shown.top, bus.panels[1].shown.top, bus.panels[2].shown.top], [' 1000', '  250', '     ']);
  assert.equal(bus.panels[2].shown.bottom, '-----');
  assert.equal(bus.panels[0].shown.leds.HDG, false);
  assert.equal(bus.panels[1].shown.leds.AP, false);
  const got = [];
  for (const p of [a, b, c]) p.addEventListener('knob', (e) => got.push(`${e.detail.panel.id}:${e.detail.delta}`));
  bus.panels[1].turn(2); bus.panels[0].turn(-1);
  assert.deepEqual(got, ['panel 2:1', 'panel 2:1', 'panel 1:-1']);
  bus.panels[2].setMode('CRS');
  assert.deepEqual([a.mode, b.mode, c.mode], ['ALT', 'ALT', 'CRS']);   // the knob reports carried ALT
  // picking a panel that is already connected says so plainly (Chrome lists them all under one name)
  bus.pickNext(1);
  await assert.rejects(panels.connect(), /already connected/);
  assert.equal(panels.panels.length, 3);
  // closing the chooser without a pick
  await assert.rejects(panels.connect(), /No panel was picked/);
});

test('unplug, plug back in, reconnect after reload, forget', async () => {
  const bus = createMockMultiPanels(2);
  const panels = new MultiPanels({ hid: bus.hid });
  const a = await panels.connect(); await panels.connect();
  const gone = [];
  panels.addEventListener('disconnect', (e) => gone.push(e.detail.panel.id));
  bus.panels[0].unplug();
  await settle();
  assert.deepEqual(gone, ['panel 1']);
  assert.deepEqual(panels.panels.map((p) => p.id), ['panel 2']);
  bus.panels[0].plugIn();                                             // allowed before: opens with no click
  await settle();
  assert.deepEqual(panels.panels.map((p) => p.id).sort(), ['panel 1', 'panel 2']);   // gets the free number back
  assert.notEqual(panels.panels.find((p) => p.id === 'panel 1'), a);
  // a new page (reload): reconnect() reopens both without a chooser
  const again = new MultiPanels({ hid: bus.hid });
  for (const m of bus.panels) await m.hidDevice.close();
  const list = await again.reconnect();
  assert.equal(list.length, 2);
  // forget one, then all: the browser's permission is dropped
  await again.forget(list[0]);
  assert.equal((await bus.hid.getDevices()).length, 1);
  await again.forgetAll();
  assert.equal((await bus.hid.getDevices()).length, 0);
  assert.equal(again.panels.length, 0);
});

test('identify shows the number and flashes the lights, then restores the app output', async () => {
  const bus = createMockMultiPanels(2);
  const panels = new MultiPanels({ hid: bus.hid });
  await panels.connect(); const b = await panels.connect();
  b.setDisplay(360); b.setLed('HDG', true);
  await settle(); await b.settled();
  b.identify(40);
  await settle(); await b.settled();
  assert.equal(bus.panels[1].shown.top, '    2');
  assert.equal(bus.panels[1].shown.bottom, '-----');
  assert.ok(Object.values(bus.panels[1].shown.leds).every(Boolean));
  b.setDisplay(270);                                                  // the app keeps updating meanwhile
  await settle(); await b.settled();
  assert.equal(bus.panels[1].shown.top, '    2');
  await settle(60); await b.settled();
  assert.equal(bus.panels[1].shown.top, '  270');
  assert.equal(bus.panels[1].shown.leds.HDG, true);
  assert.equal(bus.panels[1].shown.leds.AP, false);
});

test('problems come back as plain errors', async () => {
  const busFail = createMockMultiPanels(1, { failOpen: true });
  await assert.rejects(new MultiPanels({ hid: busFail.hid }).connect(), /Could not open the panel/);
  const writeFail = createMockMultiPanels(1, { failFeature: true });
  const panels = new MultiPanels({ hid: writeFail.hid });
  const errors = [];
  panels.addEventListener('connect', (e) => e.detail.panel.addEventListener('error', (x) => errors.push(x.detail.message)));
  const p = await panels.connect();
  p.setDisplay(1);
  await settle(); await p.settled();
  assert.ok(errors.some((m) => /Could not update the display/.test(m)), errors.join());
  await assert.rejects(new MultiPanels({ hid: null }).connect(), /no WebHID/);
});

test('open: reads where the dial is without a touch; falls back to null when the panel cannot answer', async () => {
  const bus = createMockMultiPanels(1);
  bus.panels[0].setMode('CRS');
  const p = await new MultiPanels({ hid: bus.hid }).connect();
  assert.equal(p.mode, 'CRS');
  const bus2 = createMockMultiPanels(1, { noReadBack: true });
  const p2 = await new MultiPanels({ hid: bus2.hid }).connect();
  assert.equal(p2.mode, null);
});
