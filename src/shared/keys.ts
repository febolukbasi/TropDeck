/**
 * Keyboard shortcut parsing. Deliberately free of Electron imports so it can be
 * unit tested in plain Node and reused by both processes.
 */

const isMac = process.platform === 'darwin';

const MODIFIER_ALIASES: Record<string, string> = {
  ctrl: 'ctrl',
  control: 'ctrl',
  cmd: 'meta',
  command: 'meta',
  super: 'meta',
  win: 'meta',
  meta: 'meta',
  commandorcontrol: isMac ? 'meta' : 'ctrl',
  cmdorctrl: isMac ? 'meta' : 'ctrl',
  alt: 'alt',
  option: 'alt',
  shift: 'shift'
};

export interface ParsedCombo {
  modifiers: string[];
  key: string;
}

/** "Ctrl+Shift+M" -> { modifiers: ['ctrl','shift'], key: 'M' } */
export function parseCombo(combo: string): ParsedCombo {
  const parts = (combo ?? '')
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) throw new Error('The shortcut is empty.');

  const modifiers: string[] = [];
  let key = '';
  for (const part of parts) {
    const alias = MODIFIER_ALIASES[part.toLowerCase()];
    if (alias) {
      if (!modifiers.includes(alias)) modifiers.push(alias);
    } else if (key) {
      throw new Error(`The shortcut "${combo}" has more than one main key.`);
    } else {
      key = part;
    }
  }
  if (!key) throw new Error(`The shortcut "${combo}" needs a key besides the modifiers.`);
  return { modifiers, key };
}

const NAMED_ACCELERATORS: Record<string, string> = {
  ESC: 'Escape',
  ESCAPE: 'Escape',
  ENTER: 'Return',
  RETURN: 'Return',
  SPACE: 'Space',
  TAB: 'Tab',
  BACKSPACE: 'Backspace',
  DELETE: 'Delete',
  INSERT: 'Insert',
  HOME: 'Home',
  END: 'End',
  PAGEUP: 'PageUp',
  PAGEDOWN: 'PageDown',
  UP: 'Up',
  DOWN: 'Down',
  LEFT: 'Left',
  RIGHT: 'Right',
  PRINTSCREEN: 'PrintScreen'
};

/** Converts our combo format to an Electron global-shortcut accelerator. */
export function toAccelerator(combo: string): string {
  const { modifiers, key } = parseCombo(combo);
  const map: Record<string, string> = { ctrl: 'Control', alt: 'Alt', shift: 'Shift', meta: 'Super' };
  const upper = key.toUpperCase();
  const normalizedKey =
    key.length === 1 ? upper : /^F\d{1,2}$/.test(upper) ? upper : NAMED_ACCELERATORS[upper] ?? upper;
  return [...modifiers.map((m) => map[m]), normalizedKey].join('+');
}

const SENDKEYS_NAMED: Record<string, string> = {
  ENTER: '{ENTER}',
  RETURN: '{ENTER}',
  TAB: '{TAB}',
  ESC: '{ESC}',
  ESCAPE: '{ESC}',
  BACKSPACE: '{BACKSPACE}',
  DELETE: '{DELETE}',
  INSERT: '{INSERT}',
  HOME: '{HOME}',
  END: '{END}',
  PAGEUP: '{PGUP}',
  PAGEDOWN: '{PGDN}',
  UP: '{UP}',
  DOWN: '{DOWN}',
  LEFT: '{LEFT}',
  RIGHT: '{RIGHT}',
  SPACE: ' ',
  CAPSLOCK: '{CAPSLOCK}',
  PRINTSCREEN: '{PRTSC}'
};

/** SendKeys treats these as control characters, so they have to be wrapped. */
export function escapeSendKeys(text: string): string {
  return text.replace(/[+^%~(){}[\]]/g, (m) => `{${m}}`);
}

export function comboToSendKeys(combo: string): string {
  const { modifiers, key } = parseCombo(combo);
  const prefix =
    (modifiers.includes('ctrl') ? '^' : '') +
    (modifiers.includes('alt') ? '%' : '') +
    (modifiers.includes('shift') ? '+' : '');
  const upper = key.toUpperCase();
  let main: string;
  if (/^F\d{1,2}$/.test(upper)) main = `{${upper}}`;
  else if (SENDKEYS_NAMED[upper]) main = SENDKEYS_NAMED[upper];
  else if (key.length === 1) main = escapeSendKeys(key.toLowerCase());
  else throw new Error(`TropDeck does not know the key "${key}".`);
  return prefix + main;
}

export const MAC_KEY_CODES: Record<string, number> = {
  ENTER: 36,
  RETURN: 36,
  TAB: 48,
  SPACE: 49,
  DELETE: 51,
  BACKSPACE: 51,
  ESC: 53,
  ESCAPE: 53,
  LEFT: 123,
  RIGHT: 124,
  DOWN: 125,
  UP: 126,
  F1: 122,
  F2: 120,
  F3: 99,
  F4: 118,
  F5: 96,
  F6: 97,
  F7: 98,
  F8: 100,
  F9: 101,
  F10: 109,
  F11: 103,
  F12: 111,
  F13: 105,
  F14: 107,
  F15: 113,
  F16: 106,
  F17: 64,
  F18: 79,
  F19: 80
};

/** Splits a command-line argument string, keeping quoted groups together. */
export function splitArgs(input: string): string[] {
  const out: string[] = [];
  const re = /"([^"]*)"|'([^']*)'|(\S+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(input ?? '')) !== null) out.push(m[1] ?? m[2] ?? m[3]);
  return out;
}
