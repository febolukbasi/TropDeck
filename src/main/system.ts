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


// ---- bring the opened app to the front (Windows) ------------------------------------
// Windows stops a background app (TropDeck, when you press a pad key) from handing focus to
// another window: the opened program stays behind and only blinks in the taskbar. This finds
// that program's main window and brings it forward, using the standard Alt-key trick that
// lets SetForegroundWindow through.
const FRONT_SCRIPT = String.raw`
param([string]$name)
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class TDWin {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
}
"@
if ($name -eq '::browser') {
  $prog = (Get-ItemProperty 'HKCU:\Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice' -ErrorAction SilentlyContinue).ProgId
  if (-not $prog) { exit 0 }
  switch -Wildcard ($prog) {
    'Opera*'   { $name = 'opera' }
    'Chrome*'  { $name = 'chrome' }
    'MSEdge*'  { $name = 'msedge' }
    'Firefox*' { $name = 'firefox' }
    'Brave*'   { $name = 'brave' }
    'Vivaldi*' { $name = 'vivaldi' }
    default {
      $cmd = (Get-ItemProperty ('Registry::HKEY_CLASSES_ROOT\' + $prog + '\shell\open\command') -ErrorAction SilentlyContinue).'(default)'
      if (-not $cmd) { exit 0 }
      if ($cmd -match '"([^"]+\.exe)"') { $exe = $Matches[1] } elseif ($cmd -match '^(\S+\.exe)') { $exe = $Matches[1] } else { exit 0 }
      $name = [System.IO.Path]::GetFileNameWithoutExtension($exe)
    }
  }
}
$p = Get-Process -Name $name -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowHandle -ne 0 } | Select-Object -First 1
if (-not $p) { exit 0 }
$h = $p.MainWindowHandle
if ([TDWin]::IsIconic($h)) { [TDWin]::ShowWindow($h, 9) | Out-Null }
[TDWin]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero)
[TDWin]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
[TDWin]::SetForegroundWindow($h) | Out-Null
`;

/** Process name (no .exe) of an executable or shortcut, or null when it isn't one. */
function processNameOf(path: string): string | null {
  let target = path;
  if (/\.lnk$/i.test(target)) {
    try {
      target = shell.readShortcutLink(target).target;
    } catch {
      return null;
    }
  }
  const m = /([^\\/]+)\.exe$/i.exec(target);
  if (!m) return null;
  // Opera (and Opera GX) start through launcher.exe; the window belongs to opera.exe.
  if (/^launcher$/i.test(m[1]) && /opera/i.test(target)) return 'opera';
  return m[1];
}

/** Fire and forget: give the program a moment to open its window, then bring it forward. */
export function bringToFront(name: string | null, delayMs = 700): void {
  if (process.platform !== 'win32' || !name) return;
  setTimeout(() => {
    const wrapped = `& { ${FRONT_SCRIPT} } -name '${name.replace(/'/g, "''")}'`;
    powershell(wrapped).catch((err) => logger.warn('launch', `Could not bring ${name} to the front: ${err.message}`));
  }, delayMs);
}

export async function openUrl(url: string): Promise<void> {
  const trimmed = (url ?? '').trim();
  if (!isSafeUrl(trimmed)) {
    throw new Error(`"${trimmed || 'empty'}" is not a URL TropDeck will open.`);
  }
  await shell.openExternal(trimmed);
  // Web links open in the default browser; mailto: and other app links in their own app.
  if (/^https?:/i.test(trimmed)) bringToFront('::browser');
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
    bringToFront(processNameOf(path));
    return;
  }

  const error = await shell.openPath(path);
  if (error) throw new Error(`This file could not be opened: ${error}`);
  bringToFront(processNameOf(path));
}
