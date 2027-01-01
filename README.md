# TropDeck

A Stream Deck you build yourself for about €32, plus the app that runs it. **No soldering.**
TropDeck is part of the [TropVerse](https://febolukbasi.github.io/TropVerse/) family.

- **The pad:** a Raspberry Pi Pico H on Pimoroni's Pico RGB Keypad Base. 16 soft keys,
  each lit in any colour.
- **The app:** a desktop deck for Windows. Every pad key runs the button in the same spot
  on screen, the keys glow in your buttons' colours, OBS buttons light up while their scene,
  mute or recording is on, and the app updates itself from this repo.
- **The case:** a plain angled 3D-printed case, three parts in one print, no supports, no screws.

## Start here

| I want to… | Go to |
|---|---|
| **Build one from scratch** (parts, Pico setup, app, OBS, case, fixes) | 📖 **[The build guide](docs/BUILD-GUIDE.md)** |
| Download the app, the Pico code or the case STLs | ⬇️ **[Latest release](https://github.com/febolukbasi/TropDeck/releases/latest)** |
| Change the case to fit my pad | [`hardware/case/TropDeck_case.scad`](hardware/case/TropDeck_case.scad) (OpenSCAD) |
| See the Pico code | [`firmware/code.py`](firmware/code.py) (CircuitPython) |

### The short version

1. Buy a **Pico RGB Keypad Base** and a **Pico H** (about €32, e.g. Kiwi Electronics).
2. Put the keypad together and push the Pico **firmly** into its sockets, USB end at the **USB** mark.
3. Install **CircuitPython** on the Pico, add the **`adafruit_hid`** library folder and **`code.py`**.
   The keys light up in a soft gradient.
4. Install **TropDeck** from the [latest release](https://github.com/febolukbasi/TropDeck/releases/latest),
   click **Connect**, and pick the cable direction under **Settings → Pad → Orientation**.
5. In OBS, enable **Tools → WebSocket Server Settings** and paste the password into TropDeck.
6. Optional: print the case (`TropDeck_case_layout.stl`, PLA, no supports).

Every step, plus all the fixes, is in the **[build guide](docs/BUILD-GUIDE.md)**.

### Updates

The installed app checks this repo's Releases. Look under **Settings → General → Check for updates**,
or click the **Update** pill in the top bar when one shows up. To release a new version, bump
`version` in `package.json` and push to `main` (a version with a `-`, like `1.4.4-beta.1`, becomes a
test version / pre-release): GitHub Actions builds the installer and the
case files and publishes the release ([`.github/workflows/release.yml`](.github/workflows/release.yml)).

---

## How the pieces fit

```
 Pad (Pico + RGB Keypad)  ──USB──►  TropDeck app  ──WebSocket──►  OBS
   16 keys, 16 LEDs                  runs the button                scenes, mute, record
        ▲                                 │
        └──────── key colours ◄───────────┘
```

| What you do | What happens |
| --- | --- |
| Tap a pad key | The button in the same spot on the visible page runs |
| Hold a pad key | Its **Hold** steps run instead (set them in the button's *Hold* tab) |
| Switch page | The pad follows: keys re-light for the new page |
| Close the app | Within 3 s the pad becomes a plain keyboard: F13-F24 and Ctrl+Shift+F13-F16 |
| Unplug and replug | The app finds the pad again by itself |

The pad maps to the **top-left 4×4** of each page. New pages are 4×4 so they match exactly.
Mounted the pad sideways? **Settings → Pad → Orientation**.

---

## What's new compared to StreamHUD

TropDeck started from StreamHUD and keeps everything it did (sounds, OBS, macros, hotkeys,
profiles, pages, backups). On top of that:

- **Hardware pad support** over USB, with no drivers and no native modules
- **Key lighting** that follows your buttons' colours and OBS state
- **Hold actions**: a second set of steps on a long press, on the pad or with the mouse
- **Live OBS state on tiles**: *On air*, *Muted*, *Rec*, no setup needed
- **Search** every button with `/`; Enter runs it, Shift+Enter jumps to its page
- **Home screen** in the TropVerse style: greeting, weekly stats, favourite button,
  recent activity, and a setup checklist
- **Pad tab** in Settings: live key tester, orientation, brightness, one-click firmware save
- The TropVerse look: Outfit type, dark teal surfaces, pastel badges

---

## Using it

**Add a button**: click any empty square. **Edit**: the pencil, double-click, or right-click.
**Rearrange**: drag. **Run**: click, or press its key on the pad. **Lock** the deck before
you go live so nothing moves by accident.

**Pages** hold as many buttons as you like; the *Go to page* action jumps between them, and
*Back* returns. **Profiles** are whole decks (Streaming, Gaming, Editing), switched from the
top bar.

**Global shortcuts** (Behaviour tab) fire even when TropDeck is in the background.

**Sounds**: add files under *Sounds*, then pick them in a *Play sound* action. To send them
into your stream, install a virtual audio cable and choose it under Settings → Audio.

### What buttons can do

| Action | What it does |
| --- | --- |
| **Play sound** | Volume, looping, stop-after, stop other sounds, wait for the end |
| **OBS** | Scenes, stream, record, sources, mute, volume, media, studio mode, transitions |
| **Keyboard shortcut** | Press any combination in the window in front |
| **Launch app or file** | Programs with arguments, documents, folders |
| **Open URL** | In your normal browser |
| **Text & clipboard** | Copy, paste, type out, or clear |
| **Wait** | A pause between steps |
| **Go to page** | A page, next, previous, first, or back |

---

## Where your settings live

- Windows: `%APPDATA%\TropDeck\tropdeck-data.json`
- macOS: `~/Library/Application Support/TropDeck/`
- Linux: `~/.config/TropDeck/`

Writes are atomic and ten backups are kept. **Settings → Data** opens the folder, backs up
or restores.

---

## Pad troubleshooting

| Symptom | Fix |
| --- | --- |
| No RPI-RP2 drive | Use a data cable; hold BOOTSEL *before* plugging in |
| Keys don't light at all | `code.py` missing or `adafruit_hid` not in `lib`; open the CIRCUITPY drive and check |
| Pad dot stays yellow | Close Thonny/Mu/serial monitors; click **Pad**; replug |
| Wrong key fires | Settings → Pad → Orientation |
| A key sticks or misses | Loosen or tighten the retainer-plate screws a quarter turn |
| Works in the app, not without it | Bind F13-F24 in OBS (Settings → Hotkeys); press the pad key in the field |

---

## For developers

### Requirements

Node.js 18 or newer. Nothing else — there are no native modules, so no Visual Studio
Build Tools, no Python, no `node-gyp`.

### Commands

```bash
npm install          # install dependencies
npm run dev          # Vite dev server + Electron, hot reload for the UI
npm run typecheck    # TypeScript, no emit
npm test             # 54 tests, no browser or Electron needed
npm run build        # compile main, preload and renderer into dist/
npm start            # build, then run the built app
npm run package:win  # installer + portable .exe into release/
npm run package:mac  # .dmg
npm run package:linux# AppImage
```

`Build EXE.bat` is `npm install` → `npm run build` → `electron-builder --win` with
friendly error messages wrapped around it.

### Layout

```
TropDeck/
├─ Build EXE.bat            One-click Windows build
├─ firmware/code.py         CircuitPython firmware for the pad (Pico + RGB Keypad)
├─ scripts/
│  ├─ build-main.mjs        esbuild bundle for main + preload
│  ├─ build-tests.mjs       bundles the modules under test
│  ├─ dev.mjs               Vite + Electron together
│  └─ gen-icons.mjs         generates the app and tray icons
├─ src/
│  ├─ shared/               used by both processes, no Electron imports
│  │  ├─ types.ts           the data model
│  │  ├─ defaults.ts        factories and starter layout
│  │  ├─ reducer.ts         every data mutation, as a pure function
│  │  ├─ validate.ts        sanitising, import validation, URL allowlist
│  │  └─ keys.ts            shortcut parsing
│  ├─ main/                 Electron main process
│  │  ├─ main.ts            window, protocol, lifecycle, single instance
│  │  ├─ preload.ts         the only bridge to the renderer
│  │  ├─ store.ts           atomic JSON persistence with backups
│  │  ├─ obs.ts             OBS WebSocket v5, reconnect, cached state
│  │  ├─ system.ts          launching, keystrokes, clipboard, URLs
│  │  ├─ hotkeys.ts         global shortcuts and conflict detection
│  │  ├─ ipc.ts             every IPC handler
│  │  ├─ tray.ts            system tray
│  │  └─ logger.ts          logging with password redaction
│  └─ renderer/             React UI
│     ├─ actions/           action registry + macro executor
│     ├─ audio/             audio engine
│     ├─ components/        UI (Hero = home screen, PadSettings = Pad tab)
│     ├─ hardware/padLink.ts USB serial link to the pad: protocol, reconnect, key mapping
│     └─ state/store.tsx    app state, persistence, navigation
└─ tests/                   node:test suites
```

### Adding a new action type

The action system is a registry, so a new type needs three small edits and no changes to
the executor, the grid, or persistence:

1. `src/shared/types.ts` — add the name to `ActionType` and its shape to `ActionConfigMap`
2. `src/shared/defaults.ts` — add its defaults, label and icon
3. `src/renderer/actions/registry.ts` — `register()` a handler with `describe` and `run`

Add a form branch in `ActionEditor.tsx` and it appears in the picker.

### Tests

```bash
npm test
```

Covers profile and page CRUD, button create/edit/delete/duplicate/move, drag-swap,
grid resizing with overflow rescue, restart persistence, corrupted-file repair, invalid
imports, delay clamping, URL scheme blocking, shortcut parsing, and the executor:
step ordering, per-step delays, stop-on-error versus continue, cancellation mid-macro,
rapid double-click protection, empty buttons, disabled buttons, and unknown action types.

The suite runs in plain Node — the modules under test are bundled by esbuild first, so no
Electron or browser is involved.

### Environment variables

Only one, set automatically by `npm run dev`:

| Variable | Purpose |
| --- | --- |
| `VITE_DEV_SERVER_URL` | When set, the app loads the UI from the dev server and opens DevTools. When unset, it loads the built files. |

There is nothing to configure before a build.

---

## Design decisions worth knowing

**JSON instead of SQLite.** The whole config is a few hundred kilobytes, read once at
startup. `better-sqlite3` is a native module, which would mean every person building from
source needs a C++ toolchain — the most common reason an Electron build fails on a clean
Windows machine. Atomic writes plus rolling backups give the same safety with a
dependency you can open in Notepad.

**No robotjs or nut.js.** Keystrokes go through PowerShell `SendKeys` on Windows,
`osascript` on macOS, and `xdotool` on Linux. Again: no native compilation.

**One runtime dependency.** `obs-websocket-js`. Everything else is a build tool.

**The pad talks over Web Serial, not a native module.** Electron exposes the browser's serial
API; the main process only answers its permission prompts, and only for Pico vendor IDs.
So building still needs nothing but Node.js.

**The pad decides when the app is there.** The app sends `PING` every second; after 3 s of
silence the firmware falls back to keyboard mode. That works the same on every OS and
needs no DTR or driver tricks.

### Pad protocol (one line each, newline-terminated)

| Direction | Message |
| --- | --- |
| pad → app | `TROPDECK HELLO keys=16 rows=4 cols=4 fw=1` |
| pad → app | `KEY <n> DOWN`, `KEY <n> UP` (key 0 is top-left) |
| app → pad | `PING`, `LEDS <16 × RRGGBB>`, `LED <n> <RRGGBB>`, `BRI <1-31>` |

Any board that speaks this can be a TropDeck pad: a hand-wired Pico, a Keybow 2040, more keys.

---

## Limitations, stated plainly

- **Keystrokes go to the window that has focus.** TropDeck hands focus back to your
  previous window first (the "give focus back" switch on those actions, on by default).
  It cannot send keys to a specific background window — no application can do that
  reliably on Windows.
- **Linux keyboard actions need `xdotool`** (`sudo apt install xdotool`). Everything else
  works without it. Windows and macOS need nothing extra.
- **Global shortcuts cannot override the OS.** `Ctrl+Alt+Delete` and similar are reserved
  by Windows. TropDeck tells you when a shortcut cannot be registered instead of failing
  silently.
- **Some full-screen anti-cheat games block simulated input.** That is the anti-cheat
  doing its job, not a bug here.
- **The .exe is not code-signed.** Windows SmartScreen will warn on first run — click
  *More info* → *Run anyway*. Signing needs a certificate you buy; if you have one, add
  `certificateFile` and `certificatePassword` to the `win` block in `package.json`.
- **"Start with Windows" only applies to the installed version**, not the portable .exe.

---

## Troubleshooting the build

### "Cannot create symbolic link : A required privilege is not held by the client"

The most common failure, and the least intuitive. Before packaging, electron-builder
unpacks a code-signing toolkit whose archive contains macOS symbolic links. Windows
treats creating a symlink as a privileged operation, so the extraction fails — even
though TropDeck does not sign anything and never uses that toolkit.

Your code is fine. Only the last step failed. Fix it either way:

**Turn on Developer Mode** (no admin rights needed, and it is permanent):

> Settings → System → For developers → **Developer Mode** on

**Or run the build elevated:** right-click `Build EXE.bat` → *Run as administrator*.

Then delete the half-extracted folder, or the retry reuses the broken copy:

```
%LOCALAPPDATA%\electron-builder\Cache\winCodeSign
```

Run `Build EXE.bat` again. It now checks both permissions up front, offers to relaunch
itself elevated, clears that cache automatically on failure, and as a last resort builds
`release\win-unpacked\TropDeck.exe` — a fully working app in folder form that needs no
special permissions at all.

### "EPERM", "EBUSY" or "access denied" during packaging

Antivirus quarantined the new `.exe` mid-write, or the `release` folder is open in
Explorer. Close it, add the project folder to your antivirus exclusions, run again.

### The download stops partway

Run the file again. Both npm and electron-builder resume rather than restart.

### Nothing works and you want a clean slate

Delete `node_modules`, `dist`, `release`, and
`%LOCALAPPDATA%\electron-builder\Cache`, then run `Build EXE.bat` again.

---

## Security

Imported profiles are treated as untrusted. They are validated before they touch your
data, unknown action types are stripped, a profile that fails validation cannot overwrite
anything, and before an imported profile is added you see a summary of what it contains —
with programs it would launch and keys it would press highlighted. Nothing runs until you
press a button yourself.

URLs are checked against an allowlist of schemes; `javascript:`, `file:` and `data:` are
refused. The renderer has no Node access and reaches the system only through named
channels in the preload bridge. Your OBS password is stored in your local config file and
is stripped out of anything written to the log.

## License

MIT.
