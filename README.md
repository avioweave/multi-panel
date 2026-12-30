<a href="https://avioweave.github.io/"><img src="https://avioweave.github.io/brand/avioweave-icon-rounded.svg" width="32" height="32" alt="AvioWeave" align="left"></a>

# AvioWeave Multi Panel

<img src="icon.svg" width="72" height="72" alt="icon" align="right">


![AvioWeave Multi Panel: From browser to cockpit](docs/social-preview-640.jpg)

AvioWeave Multi Panel. Part of the AvioWeave family of browser-based flight simulator peripherals. AvioWeave is a
collection of open-source libraries that connects physical flight simulator hardware to web browsers, enabling
cross-platform cockpit integration without manufacturer-specific desktop software.

**See the family together:** [AvioWeave Sim](https://github.com/avioweave/sim) is a browser sim where you drive and fly a real county (Warren County, Virginia). Live demo: https://avioweave.github.io/sim/ All AvioWeave libraries: https://github.com/avioweave and https://avioweave.github.io/

This library talks to a USB autopilot "multi panel" straight from a web page: it reads the mode selector, the
tuning knob, the eight autopilot buttons, the AUTO THROTTLE switch, the flaps lever and the pitch trim wheel, and it
sets the panel's two rows of five 7-segment digits and its eight button lights. Plain JavaScript modules (WebHID), no
dependencies, no build step.

Works with the **Logitech G Flight Multi Panel** (formerly Saitek Pro Flight Multi Panel), USB id `06A3:0D06`.
Not made, endorsed or supported by Logitech; the names are used only to say which hardware this talks to.

**Live demo:** https://avioweave.github.io/multi-panel/ (Chrome or Edge; works without a panel too)

> Status: 0.2.0. Built from published protocol notes, then checked on a real panel with macOS and Chrome in December
> 2026 (see Tested hardware and "What we learned on real hardware").

## What the panel is

The panel is a simple input and display device. It reports raw bits: which position the five-way selector is in
(ALT, VS, IAS, HDG, CRS), one pulse per click of the knob or the trim wheel, whether each button is held down,
where the AUTO THROTTLE switch is (ARM or OFF), and whether the spring-loaded flaps lever is held up or down.

It shows the digits and lights the computer sends: ten digits (0-9 or blank, plus a minus sign on the bottom row)
and eight button lights. It knows nothing about autopilots, altitudes or headings. The words to the left of the
digits (ALT, VS, IAS, HDG, CRS) are lit by the panel itself to match the selector; the computer can't choose them
(checked on hardware, see below). Your page holds the autopilot (or anything else) and decides what the digits mean.

This is what the publicly available documentation and open-source projects show (see Sources). We did not and will
not reverse engineer the manufacturer's driver or software.

## About the name

Avio represents aviation, while Weave represents both the World Wide Web and the interconnection of individual
cockpit components into a unified experience.

## Tested hardware

Written for the Logitech G Saitek Pro Flight Multi Panel, model number **J-U0021** (USB vendor 0x06a3, product
0x0d06). The panel's owner gave the model as "JU0021" and iFixit writes it "M/N JU0021"; Logitech writes its panel
model numbers with a dash (J-U0008, J-U0010, J-U0011), so we use J-U0021 until the label is checked. Logitech's own Flight Multi Panel specification page
lists M/N **J-U0009**, so there may be more than one label for the same panel.

| System | Status |
| --- | --- |
| macOS + Chrome | **Confirmed**, December 2026, one panel: Chrome lists it in the WebHID chooser with no driver or setup; the selector, knob, all eight buttons, the AUTO THROTTLE switch, the flaps lever, the trim wheel and the eight button lights work; the 12-byte display write works (digits, minus, blank); the panel's own report descriptor reads as documented below; the selector position is read correctly right after connecting, and again after disconnecting, moving the selector and reconnecting. |
| Windows + Chrome/Edge | Not yet tested on real hardware. |
| Linux + Chrome (udev rule) | Not yet tested on real hardware. |

## Try the demo

Open `index.html` through any web server (static files, relative paths):

```sh
python3 -m http.server 8000     # then open http://localhost:8000/
```

The page has a tiny pretend autopilot. Turn the selector to ALT, VS, IAS, HDG or CRS, and the knob changes that
value; the buttons switch their own lights; with AP on, the pretend airplane follows the selected heading, altitude
or vertical speed (and speed, with AUTO THROTTLE armed). The flaps lever moves the flaps one notch per push, and the
trim wheel trims. A picture of each panel on the page mirrors its switches, digits and lights. The picture follows
the real panel's layout: the selector reads ALT at the top, then VS, IAS, HDG on the left and CRS at the lower left;
the big square white AP button sits beside a row of orange HDG, NAV, IAS, ALT, VS buttons, with APR and REV under
HDG and NAV. The buttons themselves light up.

Every picture can be clicked or dragged: drag around the selector or the knob to turn them, drag the trim wheel up
or down, click a button, the switch or the lever. On a real panel's picture this works the pretend autopilot
directly (a web page can't move the real switches); the real panel's own controls still win when you use them.

**The display:** each row has three 16-segment letter cells (the panel lights ALT, VS, IAS, HDG or CRS there by
itself, to match the selector) and six 7-segment digit cells. The computer drives the right five digits of each
row; the picture on the page draws the leftmost digit dim because nothing found so far lights it.

**Display lab:** under each picture, "Display lab" lets you type any value into any of the 12 display bytes and send
it, or step one byte through a range of values (by hand or once a second), so you can see what your own panel does.
"All off" darkens the whole display. In code that is `panel.sendRaw(bytes)` (12 bytes, kept on the panel until
`panel.stopRaw()`). "What the panel accepts" lists every message the panel says it can send and receive (its HID
report descriptor, from `HIDDevice.collections`, field by field), and "Read back" asks the panel for its feature
report. What these showed on real hardware is in the next section. If you find something new (for example a value
that lights single segments or the letter cells), please open an issue with the byte, the value and a photo.

Without a panel the page shows a **pretend panel** you can click (selector labels, the two halves of the knob,
buttons, the switch, the lever, the trim wheel). Add `?mock=1` to the address for two pretend panels behind the
Connect button (`&panels=4` for four): the same code path as real panels, with clickable pictures.

## What we learned on real hardware

Checked on one panel with macOS and Chrome in December 2026, using the Display lab above. These go beyond what the
public sources say (or settle where they disagree).

**Digits.** A digit byte shows only its **last hex digit** (the low four bits). `0x13` shows 3, the same as `0x03`;
the first hex digit is ignored.

| Last hex digit | Bottom row | Top row |
| --- | --- | --- |
| `0`-`9` (e.g. `03`, `13`) | that digit | that digit |
| `E` (`0E`, `1E`, `2E` ...) | minus sign | **blank** |
| `A`-`D`, `F` | blank | blank |

So the minus sign works on the **bottom row only**, and any byte ending in `E` draws it there (this settles the
`0x0E` vs `0xDE` disagreement between the sources: both work). `buildReport()` throws if you ask for a minus on the
top row, instead of silently showing a blank.

**Letter cells (ALT, VS, IAS, HDG, CRS).** The digit bytes don't change them: they stay lit while the digits change.
When every digit byte is blank (`0F`), the letters go dark too. So the computer can switch the letters off, but it
can't choose which ones show; the panel picks them from the selector. Each letter cell has 16 segments and no dot.

**The sixth digit and single segments.** No value found lights the leftmost digit of a row, and no value lights single
segments. Treat the display as five digits per row, the bottom-row minus, and eight button lights.

**The panel's own description** (its HID report descriptor, as Chrome shows it):

| Bits | Fields | Declared as |
| --- | --- | --- |
| input 0-19 | 20 x 1 bit | Button page, buttons 1-20 (the selector, knob, buttons, switch, lever, trim wheel) |
| input 20-23 | 4 x 1 bit | padding |
| feature 0-79 | 10 x 8 bits | Generic Desktop usages 1-10 (the ten digits) |
| feature 80-87 | 8 x 1 bit | LED page, LEDs 1-8 (the button lights) |
| feature 88-92 | 5 x 1 bit | Button page, buttons 1-5: the same usages as the five selector positions |
| feature 93-95 | 3 x 1 bit | padding |

There is one input message and one display message, nothing hidden. The "spare" 12th byte is not plain padding: its
low five bits are declared with the selector's usages. Setting them (`01`, `02`, `04`, `08`, `10`, alone or with
digits lit) changes nothing visible, so the library still sends 0.

**Reading the selector on connect.** The panel only sends input when something changes, but asking it for feature
report 0 (`receiveFeatureReport(0)`) answers with its 3 **input** bytes, not the display: `10 00 00` with the
selector on CRS. The library does this right after opening (`panel.readSwitches()`), so `panel.mode`, the AUTO
THROTTLE switch and the flaps lever are known before anything is touched. It trusts the answer only when exactly one
selector position is set, and falls back to waiting for the first touch if the browser or panel can't answer.

## Install

The package name is **`@avioweave/multi-panel`**. It is plain ES modules with no build step, so you can
also copy the `src/` folder into your project, or install straight from GitHub (it is not on the npm registry yet):

```sh
npm install github:avioweave/multi-panel
```

```js
import { MultiPanels } from '@avioweave/multi-panel';
```

## Connect, show digits, read the knob

```js
import { MultiPanels } from './src/index.js';

const panels = new MultiPanels();
connectButton.onclick = async () => {               // browsers only show a chooser after a click
  const panel = await panels.connect();             // pick the panel in Chrome's window
  panel.setDisplay(5000, -700);                     // top row " 5000", bottom row " -700"
  panel.setLed('AP', true);                         // the AP button lights up
  panel.addEventListener('mode', (e) => console.log(e.detail.mode));     // 'HDG'
  panel.addEventListener('knob', (e) => console.log(e.detail.delta));    // +1 clockwise, -1 counter-clockwise
  panel.addEventListener('button', (e) => console.log(e.detail.control, e.detail.pressed));   // 'AP', true
};
panels.reconnect();                                 // next visit: reopens allowed panels, no clicks at all
```

## API in short

- `new MultiPanels(options)`: finds panels. Options: `reverseKnob`, `reverseTrim` (swap a direction), `hid` (tests).
  - `connect()` → a `MultiPanel` (shows the chooser; call it from a click)
  - `reconnect()` reopens every panel the site is already allowed to use (also happens by itself when an allowed
    panel is plugged back in)
  - `forget(panel)` / `forgetAll()` disconnect and drop the browser's permission, so the chooser shows again
  - `panels` lists the open panels; events `connect`, `disconnect`, `error`
  - `MultiPanels.support()` → `{ hid, secure }`
- `MultiPanel`: one physical panel.
  - `id` (`panel 1`, `panel 2` …) and `number`
  - `setDisplay(top, bottom)`: a number or text per row, up to 5 characters of `0-9`, space and `-`; `''` or `null` =
    blank. Numbers are rounded and lined up on the right. Too long or a letter is an error at once.
  - `setLed(name, on)` / `setLeds({ AP: true, NAV: false })`: names `AP HDG NAV IAS ALT VS APR REV`
  - `clear()`, `identify(ms = 3000)` (shows the panel's number and lights everything), `close()`, `forget()`
  - `mode` (`null` until the panel first reports), `state` `{ mode, buttons, autoThrottle, flaps }`,
    `shown` (decoded from the last report the panel accepted, for on-page mirrors)
  - events `mode` `{mode}`, `knob` `{delta}`, `button` `{control, pressed}`, `autothrottle` `{armed}`,
    `flaps` `{position: 'up' | 'center' | 'down'}`, `trim` `{delta: +1 nose up | -1 nose down}`,
    `input` (every raw report), `disconnect`, `error`
  - `userData`: free space for your app
- Calling `setDisplay()` every frame is fine: one report travels at a time, the newest values win, and a report
  identical to the last one is not sent again.
- `createMockMultiPanels(n, opts)`: pretend panels for tests (`setMode`, `press`, `release`, `click`, `turn`, `trim`,
  `autoThrottle`, `flaps`, `raw`, `shown`, `reports`, `unplug`, `plugIn`).
- Pure helpers from `protocol.js`: `decodeInput`, `encodeRow`, `buildReport`, `decodeReport`.

### Knowing the selector right after connecting

The panel sends a report only when something changes. To know where the selector is straight away, `open()` asks the
panel for its current switch bytes (see "Reading the selector on connect" above) and fires the `mode` event. If that
answer is missing or doesn't look right, `panel.mode` stays `null` until the first touch of any control (every
report carries the selector and the ARM switch); the demo then says "Turn the mode selector once".

### More than one panel

Every panel is its own `MultiPanel` with its own digits, lights and events, so several panels work at once (one
`connect()` click per panel). There is no pairing step: unlike the instrument panel, everything on this panel is one
HID device, so one pick in the chooser is one complete panel.

WebHID gives no serial number (and this panel usually has none anyway), and Chrome lists every multi panel under the
same name. So panels are numbered in the order they open (`panel 1`, `panel 2`, the lowest free number), and
`panel.identify()` shows that number on the panel's own display for three seconds. After a reload the browser may
hand them back in another order; press Identify again. Picking a panel that is already connected gives a plain
"already connected, pick the other one" error.

## Browser support

| Browser | Multi panel (WebHID) |
| --- | --- |
| Chrome, Edge (desktop) | yes |
| Opera and other Chromium browsers | usually |
| Firefox, Safari | no (the demo's pretend panel still works) |

WebHID needs a **secure context**: `https://…` or `http://localhost`, and a click the first time (the browser asks
which device to allow). Chrome hides HID devices whose collections it protects (keyboards, mice, security keys);
it does list this panel (checked with Chrome on macOS).

### macOS

Nothing should need installing: the panel is a standard HID device, which WebHID reads through macOS's own HID
driver. Quit any other program that drives the panel first. (Confirmed with Chrome on macOS.)

### Windows

The panel is a standard HID device, so WebHID should reach it alongside or without the Logitech software. If the
vendor software is running and keeps writing the display, quit it. (Not yet confirmed on real hardware.)

### Linux

Your user needs permission to open the device. A udev rule, for example `/etc/udev/rules.d/70-multi-panel.rules`:

```
KERNEL=="hidraw*", ATTRS{idVendor}=="06a3", ATTRS{idProduct}=="0d06", MODE="0660", TAG+="uaccess"
```

then `sudo udevadm control --reload` and replug the panel.

## If something looks wrong

- Knob or trim wheel goes the wrong way: `new MultiPanels({ reverseKnob: true })` / `{ reverseTrim: true }`.
- Digits stay dark but buttons and lights work: one project reports that on USB 3 hubs; plug the panel straight into
  the computer.
- Listen to the `input` event to see every raw report while testing.

## How it works (protocol)

The panel is one USB HID device, vendor `0x06A3`, product `0x0D06`, report id 0 throughout.

**Input report** (panel → computer), 3 bytes (some tools read a 4th byte, always 0):

| Byte | Bit | Meaning |
| --- | --- | --- |
| 0 | 0-4 | selector: ALT, VS, IAS, HDG, CRS (exactly one set while it rests on a position) |
| 0 | 5 / 6 | knob: one click clockwise / counter-clockwise (a pulse) |
| 0 | 7 | AP button |
| 1 | 0-6 | buttons HDG, NAV, IAS, ALT, VS, APR, REV |
| 1 | 7 | AUTO THROTTLE on ARM |
| 2 | 0 / 1 | flaps lever held up / down |
| 2 | 2 / 3 | pitch trim wheel: nose down / nose up (a pulse) |

Every report carries the current selector and ARM switch bits; buttons are 1 while held.

**Feature report** (computer → panel; HID SET_REPORT, type feature, report id 0), 12 bytes:

| Byte | Meaning |
| --- | --- |
| 0-4 | top row, one byte per digit, left to right |
| 5-9 | bottom row |
| 10 | button lights: bit 0 AP, 1 HDG, 2 NAV, 3 IAS, 4 ALT, 5 VS, 6 APR, 7 REV |
| 11 | spare: low 5 bits declared as the selector positions, top 3 padding; no visible effect (we send 0) |

Digit codes: `0x00`-`0x09` show 0-9, `0x0F` is blank, `0x0E` is a minus sign (bottom row only). On real hardware only
the last hex digit counts (see "What we learned on real hardware").
With hidapi-style tools the buffer is 13 bytes because the report id `0x00` goes first; in WebHID it is
`device.sendFeatureReport(0, twelveBytes)`. The library sends as many bytes as the panel's HID descriptor declares
(12 on the real panel).

### Where the sources agree and where they don't

- Input bits, LED bits, digit codes 0-9 and blank `0x0F`, the 12-byte feature layout: all three sources agree.
- **Minus sign:** `0x0E` in saitek-plugin-xplane and SaitekBridge, `0xDE` in fpanels (both end in `E`). We send `0x0E`
  and read any byte ending in `E` on the bottom row back as a minus. On real hardware both work, on the **bottom** row
  only, as fpanels says.
- **Trim bits:** fpanels and SaitekBridge say `0x04` = nose down, `0x08` = nose up; saitek-plugin-xplane's notes list
  it both ways in two tables. We follow the two that agree (`reverseTrim` swaps it). The trim wheel works on the real panel with the default.
- **Spare 12th byte:** fpanels says the Windows software sends `0xFF` there with no visible effect; the other two send
  0. On real hardware no value had a visible effect.
- **Masking per mode:** fpanels says that with IAS, HDG or CRS selected only three digits of the top row show and the
  bottom row stays blank, and that an all-blank report also turns off the labels. The labels part is confirmed on real hardware; the
  three-digit masking is not checked yet.

### Not confirmed yet

- The IAS/HDG/CRS three-digit masking described above (the library doesn't rely on it).
- Windows and Linux (only macOS + Chrome has been tried).
- Whether a decimal point exists on this panel (one source shows `0xD0` OR'ed as a decimal point on the **radio**
  panel; the library does not offer one).

### Sources

Reimplemented from the documented behavior below; no code was copied from any of them. Read on 2026-12-25.

- Björn Andersson (bjanders), **fpanels** ([GitHub](https://github.com/bjanders/fpanels), MIT): README tables for the
  multi panel's input bits, digit codes, LED byte, the 12-byte feature report and the blank/minus behavior.
- Joseph D Poirier, **saitek-plugin-xplane** ([GitHub](https://github.com/saitek-xplane/saitek-plugin-xplane),
  BSD-3-Clause): `panel_info.txt` (input bits, report id 0 + 12-byte feature buffer, minus `0x0E`).
- agentkyo, **SaitekBridge-MSFS2024** ([GitHub](https://github.com/agentkyo/SaitekBridge-MSFS2024), MIT):
  `docs/PROTOCOL.md` (same layout, stated as verified on real hardware by its author; the USB 3 hub note).
- iFixit's device page and Logitech's support specification page for the model numbers.
- Chrome for Developers, [Connecting to uncommon HID devices](https://developer.chrome.com/docs/capabilities/hid)
  (WebHID, feature reports, protected collections).

## Tests

```sh
node --test test/                 # library against the mock panels (no hardware, no browser)
node test/browser-demo.mjs URL    # demo page smoke test with Playwright (clicks the pictures)
```

## License

MIT, see [LICENSE](LICENSE).
