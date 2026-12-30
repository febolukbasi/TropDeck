/** Shown once in the "What's new" note after TropDeck updates to that version. Newest first. */
export const CHANGELOG: { version: string; notes: string[] }[] = [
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
