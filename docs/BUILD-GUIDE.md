# Build your own TropDeck

A 16-key RGB stream deck you can build in an afternoon: **no soldering, no tools, about €32 in parts** (plus about €9 if you have the case printed).

You get a pad with glowing keys that switch OBS scenes, mute your mic, start recording, play sounds, open apps and more. Each key lights up in the colour of its button, and OBS keys glow brighter while their scene, mute or recording is on.

**What you'll do:** buy the parts → put the pad together → put the code on the Pico → install the app → connect OBS → (optional) print the case.

---

## 1. What to buy

| Part | Why | Price (approx., incl. VAT) |
|---|---|---|
| **Pimoroni Pico RGB Keypad Base** (PIM551) | 16 soft keys with RGB lights, a retainer plate, bolts and rubber feet | €26.61 |
| **Raspberry Pi Pico H** (the "H" has pins already attached) | The brain. *Must be the H version*: the plain Pico has no pins and needs soldering | €5.43 |
| **USB cable** (micro-USB to your PC) | Power + data. Has to be a **data** cable; some cables only charge | you probably have one |

**Total: about €32** plus shipping.

**Where to buy in the Netherlands**

| Shop | Notes |
|---|---|
| **Kiwi Electronics** (kiwi-electronics.com) | Has both parts. Shipping about €3.95 (mailbox, DHL) or €6.95 (PostNL), free from €100 |
| **Pimoroni** (pimoroni.com) | The maker of the keypad; ships to the EU |
| **Elektronica voor jou**, **Opencircuit** | Dutch shops worth checking when Kiwi is out of stock |

Search for "Pico RGB Keypad" and "Pico H". Around the holidays, parcels can take a week longer than usual.

---

## 2. Put the pad together

1. **Keypad:** lay the silicone keypad on the board so each key sits over its LED. Put the retainer plate on top and screw in the small bolts. Make them snug, **not super tight**: overtightened bolts squeeze the keys and make them stiff.
2. **Rubber feet:** if you'll use the printed case, **leave them off**, because the case holds the board. If you won't use a case, stick them under the corners.
3. **Pico:** plug the Pico H into the two black socket strips on the board.
   - **Direction matters:** the board has the Pico's outline printed on it with **USB** at one end. The Pico's USB port goes at that end. The wrong way round can damage it once you plug in power.
   - **All 40 pins go in:** 20 on each side, with no empty holes at either end and no pin outside the sockets.
   - **Push it in firmly:** really firmly, with both thumbs and even pressure, until the Pico's black plastic strips sit flat on the sockets. It feels like it might break; it won't. **This is the #1 reason a pad doesn't work.** A Pico that's only halfway in gets power (its own light comes on), but it can't talk to the keys.

---

## 3. Put the code on the Pico (about 10 minutes)

You only do this once.

1. **Download CircuitPython:** go to **circuitpython.org/board/raspberry_pi_pico/** and download the latest **.UF2** file. Take the page for the plain "Raspberry Pi Pico", not Pico 2 or Pico W. Remember the version number (for example 11.x).
2. **Setup mode:** hold the small white **BOOTSEL** button on the Pico, plug the USB cable into your PC while holding it, then let go. A drive called **RPI-RP2** appears.
3. **Install it:** drag the .UF2 file onto RPI-RP2. The Pico restarts and shows up as a drive called **CIRCUITPY**.
4. **Add the keyboard library:** go to **circuitpython.org/libraries** and download the bundle with the **same main version number** (11.x for CircuitPython 11). Unzip it, open its `lib` folder and copy the **whole `adafruit_hid` folder** (the folder, not the files inside it) into `CIRCUITPY/lib`. It should look like this:

   ```
   CIRCUITPY
   ├── code.py
   └── lib
       └── adafruit_hid
           ├── __init__.mpy
           ├── keyboard.mpy
           ├── keycode.mpy
           └── …
   ```

5. **Add the TropDeck code:** download **`code.py`** from the [latest release](https://github.com/febolukbasi/TropDeck/releases/latest) (or [`firmware/code.py`](../firmware/code.py) in this repo) and copy it onto CIRCUITPY. Replace the one that's there, and make sure it's called exactly `code.py`, not `code (1).py`.

**Check it:** within a few seconds the keys light up in a soft gradient (pink to teal), and each key flashes white while you press it.

| What you see | What it means |
|---|---|
| Soft gradient, white flash on press | 🎉 It works |
| **All keys red** | The Pico can't reach the keypad: push the Pico in firmer (step 2) |
| **Keys stay dark** | The code stopped early, usually because `adafruit_hid` is missing or in the wrong place. To see the exact error, open **code.circuitpython.org** in Chrome or Edge → USB → Connect → Serial, then press Ctrl+D |

Even without the app, the pad works as a keyboard: the keys send **F13–F24** (and Ctrl+Shift+F13–F16), which you can use as hotkeys in OBS or anything else.

---

## 4. Install the TropDeck app

1. Go to the [latest release](https://github.com/febolukbasi/TropDeck/releases/latest) and download **`TropDeck-x.y.z-x64.exe`** (the installer).
   - The **installer** gives you a Start menu entry, and the app can **update itself with one click**. Recommended.
   - The **portable** `.exe` runs without installing, but it can't update itself, so you download new versions by hand.
2. Run it. Windows may warn that the app isn't signed: click **More info → Run anyway**.
3. **Connect the pad:** close any code.circuitpython.org tab first, because it holds on to the pad. Then click **Connect** in the *Get set up* box. After this first time, the app connects on its own.
4. **Orientation:** go to the gear icon → **Pad** → **Orientation** and pick the way the USB cable points as you look at the pad. In the case (keys left, Pico right) that's **Away from you**, the default. Press the top-left key: the top-left square in the test grid should light up.

**Idle dimming:** the keys dim after 10 minutes without a press and brighten again on the next press. They never dim while you're live or recording. Change it under gear icon → **Pad** → **Dim keys when idle**.

**Updates:** go to gear icon → **General** → **Check for updates**. The app also checks by itself shortly after it starts and shows an **Update** button in the top bar when there's a new version.

---

## 5. Connect OBS

1. In OBS, go to **Tools → WebSocket Server Settings**, tick **Enable WebSocket server**, and leave the port at **4455**.
2. Click **Show Connect Info** and copy the **Server Password**.
3. In TropDeck, click **Set up** next to *Connect OBS* (or gear icon → **OBS**), paste the password and save.

The status pill turns green. The starter buttons (Live, Starting soon, BRB, Mic, Record) now control OBS.

**What a button can do.** Click a button in the app, then **Add step**. A button can run several steps in a row (a macro), and it can have a separate set of steps for when you **hold** the key.

| Step | Examples |
|---|---|
| **OBS** | Switch scene, start/stop stream or recording, mute an input, show/hide a source, studio mode, **clip that** (save replay buffer), virtual camera |
| **Counter** | +1 / −1 / reset / set: a death counter, wins, push-ups. It can write to a `.txt` file that OBS shows on stream |
| **PC & Windows** | Screenshot (snip), show desktop, lock PC, Task Manager, calculator, File Explorer, Windows settings |
| **Media & volume** | Play/pause, next/previous track, volume up/down (you pick the step size), mute: works with Spotify, YouTube and most players |
| **Play sound** | Soundboard: airhorn, applause, your own clips |
| **Keyboard shortcut** | Any key combo, for example Discord mute or a game key |
| **Launch app or file** | Open a program, folder or file. **Pick an app…** lists everything in your Start menu, including Microsoft Store apps (like Claude or WhatsApp) that have no .exe to browse to. If it's already open, it comes to the front |
| **Open URL** | Open a website in your default browser or a browser you pick (Settings → General → *Open websites with*, or per button) |
| **Text & clipboard** | Type or paste a saved text, like your socials or a !command |
| **Go to page** | Switch the deck to another page, for example a sound-effects page |
| **Wait** | Pause between steps in a macro |

### Presets: start with a ready-made profile

Under **Profiles → Add a preset** you can add a complete profile in one click. Each one is a normal profile you can rename, change or delete.

| Preset | What's on it |
|---|---|
| 🎮 **Streaming starter** | OBS scenes (Live, Starting soon, BRB, hold BRB for Ending), mic mute, record, airhorn, a sound-effects page |
| 🎧 **Music & media** | Previous, play/pause, next, stop, volume −/+, mute, Spotify, YouTube Music, SoundCloud |
| 🖥️ **Everyday PC** | Screenshot, show desktop, lock, Explorer, copy/paste/undo/redo, Task Manager, calculator, settings, Google, volume |
| 🕹️ **Gaming & Discord** | Discord mute/deafen (Discord's default shortcuts), clip that, screenshot, Discord, Steam, music, "GG WP!" and "brb" chat lines |
| 🛠️ **Streamer tools** | Death counter +1/−1/reset, clip that, replay buffer, virtual cam, mic, stream, four scenes, socials/Discord/thanks chat lines |

The OBS buttons in the presets use common scene names (Live, Starting soon, BRB, Ending) and the mic input "Mic/Aux". If yours are called something else, open the button and pick your own from the list.

### Tips and good combinations

- **Hold for a second action.** Every button can do something else when you hold it. Example: tap = BRB scene, hold = Ending scene. Or tap = next song, hold = previous song.
- **Macros: several steps on one key.** Example "Going live": switch to *Starting soon* → wait 5 minutes → switch to *Live* → unmute mic. Or "Be right back": BRB scene → mute mic → play a sound.
- **Death counter on stream.** Add a Counter step, choose a file (for example `deaths.txt`) and in OBS add a **Text** source with **Read from file**. Put +1 on one key and hold-to-reset on the same key.
- **Clip that!** In OBS, turn on the replay buffer (Settings → Output → Replay Buffer, then *Start Replay Buffer*). One press saves the last 30 seconds (or whatever you set) as a clip.
- **Pages = folders.** Keep the main page for daily things and put extras on other pages (sounds, music, games) with a "Go to page" button and a Back button.
- **Discord.** The Gaming preset uses Discord's default shortcuts (Ctrl+Shift+M mute, Ctrl+Shift+D deafen). If you changed them in Discord, change the button too.
- **Without the app.** If TropDeck is closed, the pad still sends F13–F24. Use them as hotkeys in OBS, Discord or games, so the pad keeps working without the app.
- **Colours tell you what's on.** OBS scene, mute and record buttons glow brighter while active, so you can see at a glance if you're live or muted.

---

## 6. The case (optional, but it looks great)

A plain, angled case in three parts that **print together in one go**, with **no supports and no screws**. Everything presses together.

- **Base:** the angled stand. The board sits inside it.
- **Lid:** a flat top with 16 holes. The keys stick out 1.5 mm.
- **Pico cover:** a raised block over the Pico, a nice spot for a sticker. The USB cable exits at the back.

| Front | Back (cable exit) | Print plate |
|---|---|---|
| ![Case, front](images/case-front.png) | ![Case, back](images/case-back.png) | ![Print plate](images/case-print-plate.png) |

**Files:** download **`TropDeck_case_layout.stl`** from the [latest release](https://github.com/febolukbasi/TropDeck/releases/latest). It has all three parts on one 164 × 147 mm plate, which fits almost any printer. The separate `base`, `lid` and `cap` STLs are there for reprinting one part.

**Print settings**

| Setting | Value |
|---|---|
| Material | **PLA**, matte black or dark grey looks best |
| Layer height | 0.2 mm |
| Infill | 15–20% (the base is mostly air inside, which is fine and still stiff) |
| Walls | 3 |
| Supports | **Off** |
| Placement | Exactly as in the file: the lid and cover are upside down on purpose, for a smooth top |

**Never printed before?** You don't need a printer. Local print shops and services print PLA at around **€0.10 per gram**. This case is about **77 g**, so about **€8–9**. Send them the layout STL and the settings above.

**Putting it together:** put the board in the base (no rubber feet), press the lid over the keys, then press the Pico cover into place. If something is tight, sand the edge a little. Don't force it, because PLA can crack. PLA softens around 55–60 °C, so don't leave the case in a hot car.

**Making it fit your pad:** the case is made in OpenSCAD (free) from [`hardware/case/TropDeck_case.scad`](../hardware/case/TropDeck_case.scad). The measurements at the top of that file were taken from a real pad. If yours differs, measure from the table with everything assembled, change the numbers and export a new STL (**File → Export → STL**):
- `key_h`: key top height above the board
- `pico_h`: Pico top height above the board
- `key_size`: width of one key
- `key_pitch`: distance from one key to the next
- `key_stick_out`: how far the keys poke through the lid

---

## 7. Troubleshooting

| Problem | Fix |
|---|---|
| No **RPI-RP2** drive in step 3 | Use another USB cable (it must carry data) or another USB port. Hold BOOTSEL *while* plugging in |
| Keys red | Pico not fully in the sockets: unplug, push harder, plug back in |
| Keys dark | `adafruit_hid` folder missing or one level too deep, `code.py` misnamed, or the library bundle version doesn't match CircuitPython. Read the error with code.circuitpython.org → Serial → Ctrl+D |
| Some keys feel stiff | Normal for silicone keys. Loosen the nearest retainer bolt a quarter turn |
| App says **No pad found** | Close code.circuitpython.org, Thonny, Mu, Arduino IDE or Cura (they grab the pad). Unplug and replug, then click **Connect**. The **Log** button (bottom right) lists every USB port the app saw |
| App says **Pad busy** | Another program has the pad open (see above), or TropDeck is running twice. Check the tray icon next to the clock and use **Quit** there |
| After unplugging and replugging, the keys stay on the gradient | Put the newest `code.py` on the Pico (TropDeck → Settings → Pad → **Save code.py**, save it onto CIRCUITPY). Since version 2 the Pico answers every ping, so the app notices a dead connection and reconnects by itself |
| Layout turned or mirrored | Gear icon → Pad → **Orientation**: pick the way the cable points |
| **OBS error** | Enable the WebSocket server in OBS (step 5) and check the password |
| The Pico popped out | It's a push fit. Push it back in (USB end at the USB mark). Inside the case, the cover stops it from lifting |

---

## How it works (for the curious)

- **The Pico** runs CircuitPython. It reads the 16 keys through a TCA9555 chip over I2C (GP4/GP5), and drives the 16 APA102 LEDs over SPI (GP18/GP19). GP17 enables the LED level shifter and stays low.
- **The app** talks to the Pico over USB serial with simple text lines: the Pico sends `KEY 3 DOWN`, the app sends `LEDS …` colours back, plus a `PING` every second.
- **No app running?** After 3 seconds without a ping, the Pico falls back to being a normal keyboard (F13–F24).
- **Updates** come from this repo's Releases. Pushing a new version number makes GitHub build the Windows installer, the case STLs and the Pico code automatically.

More detail for developers is in the [README](../README.md).
