import { clipboard, shell } from 'electron';
import { spawn } from 'node:child_process';
import { access, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { isSafeUrl } from '../shared/validate';
import { MAC_KEY_CODES, comboToSendKeys, escapeSendKeys, parseCombo, splitArgs } from '../shared/keys';
import { logger } from './logger';

export { parseCombo, toAccelerator, comboToSendKeys, escapeSendKeys, splitArgs } from '../shared/keys';

function run(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    let stderr = '';
    child.stderr?.on('data', (d) => (stderr += String(d)));
    child.on('error', (err) => reject(err));
    child.on('close', (code) =>
      code === 0 ? resolve() : reject(new Error(stderr.trim() || `Exit code ${code}`))
    );
  });
}

async function powershell(script: string): Promise<void> {
  await run('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-Command',
    script
  ]);
}

/**
 * Sends a key combination to whatever window currently has focus.
 * Windows uses SendKeys, macOS uses System Events, Linux uses xdotool.
 */
export async function sendCombo(combo: string, repeat = 1): Promise<void> {
  const times = Math.min(Math.max(Math.round(repeat) || 1, 1), 50);
  for (let i = 0; i < times; i++) {
    if (process.platform === 'win32') {
      const keys = comboToSendKeys(combo);
      await powershell(
        `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${keys.replace(/'/g, "''")}')`
      );
    } else if (process.platform === 'darwin') {
      const { modifiers, key } = parseCombo(combo);
      const using = modifiers
        .map(
          (m) =>
            ({ ctrl: 'control down', alt: 'option down', shift: 'shift down', meta: 'command down' })[m]
        )
        .filter(Boolean)
        .join(', ');
      const upper = key.toUpperCase();
      const body =
        MAC_KEY_CODES[upper] !== undefined
          ? `key code ${MAC_KEY_CODES[upper]}`
          : `keystroke "${key.toLowerCase().replace(/"/g, '\\"')}"`;
      const script = `tell application "System Events" to ${body}${using ? ` using {${using}}` : ''}`;
      await run('osascript', ['-e', script]);
    } else {
      const { modifiers, key } = parseCombo(combo);
      const parts = [
        ...modifiers.map((m) => ({ ctrl: 'ctrl', alt: 'alt', shift: 'shift', meta: 'super' })[m]),
        key
      ];
      await run('xdotool', ['key', '--clearmodifiers', parts.join('+')]).catch(() => {
        throw new Error('Keyboard actions on Linux need xdotool. Install it with your package manager.');
      });
    }
  }
}

/** Types literal text into the focused window. */
export async function typeText(text: string): Promise<void> {
  if (!text) return;
  if (process.platform === 'win32') {
    await powershell(
      `Add-Type -AssemblyName System.Windows.Forms; [System.Windows.Forms.SendKeys]::SendWait('${escapeSendKeys(text).replace(/'/g, "''")}')`
    );
  } else if (process.platform === 'darwin') {
    await run('osascript', [
      '-e',
      `tell application "System Events" to keystroke "${text.replace(/["\\]/g, '\\$&')}"`
    ]);
  } else {
    await run('xdotool', ['type', '--clearmodifiers', '--delay', '12', text]).catch(() => {
      throw new Error('Typing text on Linux needs xdotool. Install it with your package manager.');
    });
  }
}

export function copyText(text: string): void {
  clipboard.writeText(text ?? '');
}

export function clearClipboard(): void {
  clipboard.clear();
}

export async function pasteClipboard(): Promise<void> {
  await sendCombo(process.platform === 'darwin' ? 'Cmd+V' : 'Ctrl+V');
}

export async function openUrl(url: string): Promise<void> {
  const trimmed = (url ?? '').trim();
  if (!isSafeUrl(trimmed)) {
    throw new Error(`"${trimmed || 'empty'}" is not a URL TropDeck will open.`);
  }
  await shell.openExternal(trimmed);
}

export async function launchTarget(
  target: string,
  args: string,
  kind: 'auto' | 'shell' | 'process'
): Promise<void> {
  const path = (target ?? '').trim();
  if (!path) throw new Error('This action has no file or program selected.');

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path) || path.startsWith('mailto:')) {
    await openUrl(path);
    return;
  }

  const info = await stat(path).catch(() => null);
  if (!info) throw new Error(`"${path}" could not be found. Pick the file again.`);

  const argv = splitArgs(args);
  const wantsProcess = kind === 'process' || (kind === 'auto' && argv.length > 0 && info.isFile());

  if (wantsProcess) {
    await access(path, constants.X_OK).catch(() => {
      if (process.platform !== 'win32') {
        throw new Error(`"${path}" is not marked as executable.`);
      }
    });
    const child = spawn(path, argv, { detached: true, stdio: 'ignore', windowsHide: false });
    child.on('error', (err) => logger.error('launch', `${path}: ${err.message}`));
    child.unref();
    return;
  }

  const error = await shell.openPath(path);
  if (error) throw new Error(`This file could not be opened: ${error}`);
}
