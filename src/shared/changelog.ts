/** Shown once in the "What's new" note after TropDeck updates to that version. Newest first. */
export const CHANGELOG: { version: string; notes: string[] }[] = [
  {
    version: '1.4.4',
    notes: [
      'Unplugging and replugging the pad now reconnects by itself within a few seconds. For this, put the new Pico code on your pad once: Settings → Pad → Save code.py, save it onto the CIRCUITPY drive and replace the old one.',
      'Settings and other pop-ups now scroll when they are taller than the window.',
      'Pad connection events show up in the Log (bottom right), to help with troubleshooting.'
    ]
  },
  {
    version: '1.4.4-beta.2',
    notes: [
      'Test version: needs the new Pico code (code.py, version 2) — copy it to CIRCUITPY once. The Pico now answers every ping, so TropDeck notices a dead connection after unplugging and switches to the pad when you plug it back in.',
      'Pad connection events now show up in the Log (the Log button, bottom right).'
    ]
  },
  {
    version: '1.4.4-beta.1',
    notes: [
      'Test version: after unplugging and replugging the pad, TropDeck now switches to the new connection by itself (within a few seconds), instead of saying "connected" while the pad shows its gradient.'
    ]
  },
  {
    version: '1.4.2',
    notes: [
      'Fixed 1.4.1 getting stuck on "The pad did not answer" and never connecting. Sorry about that!',
      'Unplugging the pad is still noticed right away, and it reconnects by itself when you plug it back in.'
    ]
  },
  {
    version: '1.4.1',
    notes: [
      'Fixed the app saying "connected" after you unplugged the pad. It now notices right away and reconnects by itself when you plug it back in.',
      '"Connected" now only shows once the pad has actually answered.'
    ]
  },
  {
    version: '1.4.0',
    notes: [
      'Launch app or file → “Pick an app…”: search every app in your Start menu, including Microsoft Store apps like Claude, WhatsApp or Spotify (Store version), which have no .exe to browse to.',
      'Picked apps are shown by their name, and TropDeck tries to bring them to the front after opening.'
    ]
  },
  {
    version: '1.3.1',
    notes: [
      'Fixed the new "PC & Windows" and "Counter" steps not running ("this action type is not supported").',
      'Counter buttons now show their current value, e.g. "Deaths: 7", right on the button.'
    ]
  },
  {
    version: '1.3.0',
    notes: [
      'Presets: ready-made profiles you add with one click under Profiles → Add a preset: Music & media, Everyday PC, Gaming & Discord, Streamer tools and the Streaming starter.',
      'New "Counter" step: +1, −1, reset or set, e.g. a death counter. It can write to a .txt file that OBS shows on stream.',
      'New "PC & Windows" step: screenshot, show desktop, lock PC, Task Manager, calculator, File Explorer and Windows settings.',
      'OBS: "Clip that!" (save the replay buffer), start/stop the replay buffer and the virtual camera.',
      'Fixed "Go to page" steps forgetting their page after a restart. If your Sounds button no longer opens its page, edit it once and pick the page again.'
    ]
  },
  {
    version: '1.2.0',
    notes: [
      'New "Media & volume" step: play/pause, next and previous track, stop, volume up/down (you choose how much) and mute. Works with Spotify, YouTube in the browser and most players.',
      'Choose your browser: Settings → General → Open websites with. Each Open URL button can also pick its own browser.',
      'Bringing an app or browser to the front no longer opens Opera\'s menu.',
      'Fixed text boxes in pop-ups (like renaming a profile) losing the cursor after every letter, and spaces at the end of a profile name disappearing while typing.'
    ]
  },
  {
    version: '1.1.2',
    notes: [
      'Opening a website or program from a button now brings it to the front, even when it was already open (Windows used to keep it behind and only blink it in the taskbar). Works with Opera, Chrome, Edge, Firefox, Brave and Vivaldi.',
      'Updates now install quietly: click Restart and update, and TropDeck reopens on the new version without the installer wizard. (This update itself may still show the wizard one last time.)'
    ]
  },
  {
    version: '1.1.1',
    notes: [
      'The pad keys dim after 10 minutes without a press, and the next press brightens them right away. They never dim while you are live or recording. Change it under Settings → Pad → Dim keys when idle.',
      'This "What\'s new" note: after every update you will see what changed.'
    ]
  },
  {
    version: '1.1.0',
    notes: [
      'Updates straight from GitHub: Settings → General → Check for updates, or the Update button in the top bar.',
      'Orientation options now say which way the USB cable points. "Away from you" is the default and matches the TropDeck case.',
      'Fixed the pad showing "busy" when it was not, and Connect failing because Windows listed the pad a moment late.'
    ]
  }
];
