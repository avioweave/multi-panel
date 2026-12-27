// picture.js - a simple 2D picture of the multi panel (not to scale) that mirrors what the library reports and
// what the panel was last sent: selector, ARM switch, flaps lever, pressed buttons, both 5-digit rows, button lights.
// hitTest() turns a click on the picture into a control, so the demo can drive pretend panels with the mouse.
export const PICTURE_W = 900, PICTURE_H = 320;

const RED = '#ff4a2f', RED_OFF = '#331410';
const AMBER = '#ffa53a', AMBER_OFF = '#4a3018', WHITE = '#f4f4ee', WHITE_OFF = '#4a4c50';
const SELECTOR = { x: 105, y: 140, r: 34, labelR: 66 };
// Real panel (Lewis, Dec 27 2026): ALT at the top, then VS, IAS, HDG on the left, CRS at the lower left.
const MODE_ANGLES = { ALT: 270, VS: 240, IAS: 210, HDG: 180, CRS: 150 };   // degrees, screen coordinates (y down)
const DISPLAY = { x: 185, y: 40, w: 320, h: 165 };
const KNOB = { x: 585, y: 125, r: 46 };
const BUTTON_NAMES = ['AP', 'HDG', 'NAV', 'IAS', 'ALT', 'VS', 'APR', 'REV'];
// Real panel: AP is a bigger square white button; to its right a top row HDG NAV IAS ALT VS and, under HDG and NAV,
// a second row APR REV. The buttons themselves light up (AP white, the rest orange).
const AP_BOX = { x: 40, y: 226, w: 78, h: 78 };
const ROW = { x: 134, y: 226, w: 60, h: 34, gap: 68, row2: 270 };
const ARM = { x: 690, y: 50, w: 70, h: 100 };
const FLAPS = { x: 690, y: 180, w: 70, h: 115 };
const TRIM = { x: 800, y: 50, w: 60, h: 245 };

const at = (deg, r) => [SELECTOR.x + Math.cos(deg * Math.PI / 180) * r, SELECTOR.y + Math.sin(deg * Math.PI / 180) * r];
const inBox = (b, x, y) => x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
const buttonBox = (i) => {
  if (i === 0) return AP_BOX;                                          // AP
  const top = i <= 5, col = top ? i - 1 : i - 6;                       // HDG..VS on top, APR REV underneath
  return { x: ROW.x + col * ROW.gap, y: top ? ROW.y : ROW.row2, w: ROW.w, h: ROW.h };
};

/**
 * Draw the panel.
 * view: { state: panel.state ({ mode, buttons, autoThrottle, flaps }), shown: { top, bottom, leds } | null,
 *         trimTurns: number (moves the wheel's ridges), raw: the 12 bytes sent from the display lab, or null }
 */
export function drawPicture(ctx, view) {
  const st = view.state || { mode: null, buttons: {}, autoThrottle: false, flaps: 'center' };
  const shown = view.shown || { top: '     ', bottom: '     ', leds: {} };
  ctx.save();
  ctx.fillStyle = '#16191d'; roundRect(ctx, 0, 0, PICTURE_W, PICTURE_H, 18); ctx.fill();
  ctx.strokeStyle = '#3a4048'; ctx.lineWidth = 2; ctx.stroke();
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';

  // mode selector: five labels in an arc, the pointer aims at the reported position
  for (const [mode, deg] of Object.entries(MODE_ANGLES)) {
    const [x, y] = at(deg, SELECTOR.labelR);
    ctx.fillStyle = st.mode === mode ? '#ffd166' : '#8b949e';
    ctx.font = `${st.mode === mode ? 700 : 500} 14px system-ui, sans-serif`;
    ctx.fillText(mode, x, y);
  }
  disc(ctx, SELECTOR.x, SELECTOR.y, SELECTOR.r, '#2b3036');
  if (st.mode) {
    const [px, py] = at(MODE_ANGLES[st.mode], SELECTOR.r - 6);
    ctx.strokeStyle = '#f0f0f0'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(SELECTOR.x, SELECTOR.y); ctx.lineTo(px, py); ctx.stroke();
  } else { ctx.fillStyle = '#8b949e'; ctx.font = '12px system-ui'; ctx.fillText('?', SELECTOR.x, SELECTOR.y); }

  // display window, as on the hardware (Lewis, Dec 27 2026): per row three 17-segment letter cells, which the panel
  // lights by itself to match the selector, then six 7-segment digit cells. The public sources only describe five
  // digit bytes per row (the right five); the leftmost cell is drawn dim until a tester finds out what drives it.
  ctx.fillStyle = '#050505'; roundRect(ctx, DISPLAY.x, DISPLAY.y, DISPLAY.w, DISPLAY.h, 8); ctx.fill();
  const lit = shown.top.trim() || shown.bottom.trim();        // per fpanels an all-blank report also darkens the labels
  const topLabel = st.mode === 'VS' ? 'ALT' : st.mode || '';
  const bottomLabel = st.mode === 'ALT' || st.mode === 'VS' ? 'VS' : '';
  letters(ctx, lit ? topLabel : '', DISPLAY.x + 10, DISPLAY.y + 20);
  letters(ctx, lit ? bottomLabel : '', DISPLAY.x + 10, DISPLAY.y + 95);
  row(ctx, shown.top, DISPLAY.x + 84, DISPLAY.y + 15, view.raw?.slice(0, 5));
  row(ctx, shown.bottom, DISPLAY.x + 84, DISPLAY.y + 90, view.raw?.slice(5, 10));

  // tuning knob
  disc(ctx, KNOB.x, KNOB.y, KNOB.r, '#2b3036');
  disc(ctx, KNOB.x, KNOB.y, KNOB.r - 12, '#3a4048');
  ctx.fillStyle = '#c9d1d9'; ctx.font = '600 22px system-ui';
  ctx.fillText('↺', KNOB.x - 24, KNOB.y); ctx.fillText('↻', KNOB.x + 24, KNOB.y);

  // eight lit buttons: the whole cap glows when its light is on (AP white, the rest orange); pressed = outlined
  BUTTON_NAMES.forEach((name, i) => {
    const b = buttonBox(i), on = !!shown.leds?.[name], ap = name === 'AP';
    ctx.fillStyle = on ? (ap ? WHITE : AMBER) : (ap ? WHITE_OFF : AMBER_OFF); roundRect(ctx, b.x, b.y, b.w, b.h, 5); ctx.fill();
    if (st.buttons?.[name]) { ctx.strokeStyle = '#e6edf3'; ctx.lineWidth = 3; ctx.stroke(); }
    ctx.fillStyle = on ? '#16191d' : '#c9d1d9'; ctx.font = `700 ${ap ? 18 : 14}px system-ui`;
    ctx.fillText(name, b.x + b.w / 2, b.y + b.h / 2 + 1);
  });

  // auto throttle ARM / OFF switch and flaps lever
  lever(ctx, ARM, 'AUTO THROTTLE', 'ARM', 'OFF', st.autoThrottle ? -1 : 1);
  lever(ctx, FLAPS, 'FLAPS', 'UP', 'DN', st.flaps === 'up' ? -1 : st.flaps === 'down' ? 1 : 0);

  // pitch trim wheel: ridges move one step per click
  ctx.fillStyle = '#2b3036'; roundRect(ctx, TRIM.x, TRIM.y + 22, TRIM.w, TRIM.h - 40, 10); ctx.fill();
  ctx.strokeStyle = '#59616b'; ctx.lineWidth = 3;
  const shift = (((view.trimTurns || 0) % 4) + 4) % 4 * 5;
  for (let y = TRIM.y + 32 + shift; y < TRIM.y + TRIM.h - 22; y += 20) { ctx.beginPath(); ctx.moveTo(TRIM.x + 8, y); ctx.lineTo(TRIM.x + TRIM.w - 8, y); ctx.stroke(); }
  ctx.fillStyle = '#8b949e'; ctx.font = '600 11px system-ui';
  ctx.fillText('PITCH TRIM', TRIM.x + TRIM.w / 2, TRIM.y - 6);
  ctx.fillText('DN ▲', TRIM.x + TRIM.w / 2, TRIM.y + 10);
  ctx.fillText('UP ▼', TRIM.x + TRIM.w / 2, TRIM.y + TRIM.h - 6);
  ctx.restore();
}

// Shapes the demo needs for dragging: the selector and knob centers, the trim wheel box.
export const GEOMETRY = { selector: SELECTOR, knob: KNOB, trim: TRIM };

/** The selector position nearest to the angle (degrees, screen coordinates) of a point around the selector. */
export function nearestMode(x, y) {
  const deg = (Math.atan2(y - SELECTOR.y, x - SELECTOR.x) * 180 / Math.PI + 360) % 360;
  let best = null, bestD = Infinity;
  for (const [mode, d] of Object.entries(MODE_ANGLES)) {
    const diff = Math.abs(((deg - d + 540) % 360) - 180);
    if (diff < bestD) { bestD = diff; best = mode; }
  }
  return best;
}

/** What a click at picture coordinates (x, y) would operate, or null. */
export function hitTest(x, y) {
  for (const [mode, deg] of Object.entries(MODE_ANGLES)) {
    const [lx, ly] = at(deg, SELECTOR.labelR);
    if (Math.hypot(x - lx, y - ly) < 20) return { kind: 'mode', mode };
  }
  if (Math.hypot(x - SELECTOR.x, y - SELECTOR.y) <= SELECTOR.r + 6) return { kind: 'selector' };
  if (Math.hypot(x - KNOB.x, y - KNOB.y) <= KNOB.r) return { kind: 'knob', delta: x < KNOB.x ? -1 : 1 };
  for (let i = 0; i < BUTTON_NAMES.length; i++) if (inBox(buttonBox(i), x, y)) return { kind: 'button', name: BUTTON_NAMES[i] };
  if (inBox(ARM, x, y)) return { kind: 'autothrottle' };
  if (inBox(FLAPS, x, y)) return { kind: 'flaps', position: y < FLAPS.y + FLAPS.h / 2 + 8 ? 'up' : 'down' };
  if (inBox(TRIM, x, y)) return { kind: 'trim', delta: y < TRIM.y + TRIM.h / 2 ? -1 : 1 };
  return null;
}

// Where each control's middle is, for tests that click the picture.
export function controlPoint(kind, name) {
  if (kind === 'mode') return at(MODE_ANGLES[name], SELECTOR.labelR);
  if (kind === 'knob') return [KNOB.x + (name < 0 ? -20 : 20), KNOB.y];
  if (kind === 'button') { const b = buttonBox(BUTTON_NAMES.indexOf(name)); return [b.x + b.w / 2, b.y + b.h / 2]; }
  if (kind === 'autothrottle') return [ARM.x + ARM.w / 2, ARM.y + ARM.h / 2];
  if (kind === 'flaps') return [FLAPS.x + FLAPS.w / 2, name === 'up' ? FLAPS.y + 35 : FLAPS.y + FLAPS.h - 15];
  if (kind === 'trim') return [TRIM.x + TRIM.w / 2, name < 0 ? TRIM.y + 60 : TRIM.y + TRIM.h - 60];
  return null;
}

// ---------------------------------------------------------------- drawing helpers
// Segments a-g of a 7-segment digit, the usual way: a top, b top right, c bottom right, d bottom, e bottom left,
// f top left, g middle.
const SEGMENTS = { 0: 'abcdef', 1: 'bc', 2: 'abdeg', 3: 'abcdg', 4: 'bcfg', 5: 'acdfg', 6: 'acdefg', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', '-': 'g', ' ': '' };

// Six digit cells: an unknown one on the left, then the five the report drives. With raw bytes (display lab) each
// cell also shows the byte it was sent, since the page can't know what an undocumented value lights up.
function row(ctx, text, x, y, raw) {
  digit(ctx, ' ', x, y, true);
  for (let i = 0; i < 5; i++) {
    digit(ctx, text[i] ?? ' ', x + (i + 1) * 38, y);
    if (raw) { ctx.fillStyle = '#ffd166'; ctx.font = '600 10px ui-monospace, monospace'; ctx.fillText(raw[i].toString(16).padStart(2, '0'), x + (i + 1) * 38 + 13, y + 68); }
  }
}

// Three letter cells, drawn segment by segment like the real ones (Lewis counts 17 segments: 16 strokes and a dot).
// The panel lights these itself to match the selector; the page only copies what it would show.
// Segment names used here (one cell, 20 x 40 px):
//    a1  a2          top, split in two halves
//  f h i j b         f/b upper sides, h/j upper diagonals, i upper middle stroke
//    g1  g2          middle, split in two halves
//  e k l m c         e/c lower sides, k/m lower diagonals, l lower middle stroke
//    d1  d2   dp     bottom halves, and the dot
const LETTER_SEGMENTS = {
  A: 'a1 a2 b c e f g1 g2', C: 'a1 a2 f e d1 d2', D: 'a1 a2 b c d1 d2 i l', E: 'a1 a2 f e d1 d2 g1',
  G: 'a1 a2 f e d1 d2 c g2', H: 'f e b c g1 g2', I: 'a1 a2 i l d1 d2', L: 'f e d1 d2', N: 'f e h m c b',
  P: 'a1 a2 f e b g1 g2', R: 'a1 a2 f e b g1 g2 m', S: 'a1 a2 f g1 g2 c d1 d2', T: 'a1 a2 i l', V: 'f e k j',
  ' ': '',
};
const LETTER_OFF = '#200c09';                               // dimmer than RED_OFF: 17 thin strokes crowd a small cell
function letters(ctx, text, x, y) {
  const t = text.padStart(3, ' ');                          // right-aligned, as on the panel (" VS")
  for (let i = 0; i < 3; i++) letterCell(ctx, t[i], x + i * 24, y);
}
function letterCell(ctx, ch, x, y) {
  const w = 20, h = 40, L = x + 2, M = x + w / 2, R = x + w - 2, T = y + 2, C = y + h / 2, B = y + h - 2;
  const seg = {
    a1: [L, T, M, T], a2: [M, T, R, T], d1: [L, B, M, B], d2: [M, B, R, B], g1: [L, C, M, C], g2: [M, C, R, C],
    f: [L, T, L, C], e: [L, C, L, B], b: [R, T, R, C], c: [R, C, R, B], i: [M, T, M, C], l: [M, C, M, B],
    h: [L, T, M, C], j: [R, T, M, C], k: [M, C, L, B], m: [M, C, R, B],
  };
  const on = new Set((LETTER_SEGMENTS[ch] ?? '').split(' '));
  ctx.lineCap = 'round';
  // unlit segments first, very dim, so the lit letter reads clearly on top of them
  for (const pass of [false, true]) {
    for (const [name, [x1, y1, x2, y2]] of Object.entries(seg)) {
      if (on.has(name) !== pass) continue;
      const len = Math.hypot(x2 - x1, y2 - y1), gx = (x2 - x1) / len * 2.2, gy = (y2 - y1) / len * 2.2;   // gap at each end
      ctx.strokeStyle = pass ? RED : LETTER_OFF; ctx.lineWidth = pass ? 3.4 : 2.4;
      ctx.beginPath(); ctx.moveTo(x1 + gx, y1 + gy); ctx.lineTo(x2 - gx, y2 - gy); ctx.stroke();
    }
  }
  disc(ctx, x + w + 1.5, y + h - 1, 1.6, on.has('dp') ? RED : LETTER_OFF);
}

function digit(ctx, ch, x, y, unknown = false) {
  const on = SEGMENTS[ch] ?? '';
  const w = 26, h = 56, t = 5;
  const seg = { a: [x + t, y, w - 2 * t, t], d: [x + t, y + h - t, w - 2 * t, t], g: [x + t, y + h / 2 - t / 2, w - 2 * t, t],
    f: [x, y + t, t, h / 2 - t], b: [x + w - t, y + t, t, h / 2 - t], e: [x, y + h / 2, t, h / 2 - t], c: [x + w - t, y + h / 2, t, h / 2 - t] };
  for (const [name, [sx, sy, sw, sh]] of Object.entries(seg)) { ctx.fillStyle = on.includes(name) ? RED : unknown ? '#1c0b09' : RED_OFF; ctx.fillRect(sx, sy, sw, sh); }
}

function lever(ctx, box, title, upLabel, downLabel, pos) {
  ctx.fillStyle = '#8b949e'; ctx.font = '600 11px system-ui';
  ctx.fillText(title, box.x + box.w / 2, box.y - 8 + 6);
  ctx.fillText(upLabel, box.x + box.w / 2, box.y + 18);
  ctx.fillText(downLabel, box.x + box.w / 2, box.y + box.h - 6);
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2 + 6;
  ctx.fillStyle = '#2b3036'; ctx.fillRect(cx - 4, box.y + 28, 8, box.h - 46);
  disc(ctx, cx, cy + pos * (box.h / 2 - 30), 11, '#d0d7de');
}

function disc(ctx, x, y, r, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}
