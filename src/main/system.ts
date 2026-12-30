import { clipboard, shell } from 'electron';
import { spawn } from 'node:child_process';
import { access, stat } from 'node:fs/promises';
import { constants } from 'node:fs';
import { isSafeUrl } from '../shared/validate';
import type { MediaCommand, SystemCommand } from '../shared/types';
import { writeFile } from 'node:fs/promises';
import { textFilePath } from '../shared/validate';
import { mediaPresses, mediaScript } from '../shared/media';
import { APPS_FOLDER, appIdOf, processGuess } from '../shared/apps';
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
// that program's main window and brings it forward.
const FRONT_SCRIPT = String.raw`
param([string]$name)
Add-Type @"
using System; using System.Runtime.InteropServices;
public static class TDWin {
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int n);
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
  [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, IntPtr pid);
  [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint a, uint b, bool attach);
  [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
  [DllImport("user32.dll")] public static extern void mouse_event(uint flags, int dx, int dy, uint data, UIntPtr extra);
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
# A zero-distance mouse move counts as fresh input (unlike an Alt tap, no app reacts to it),
# and borrowing the current foreground window's input queue lets the switch through.
[TDWin]::mouse_event(0x0001, 0, 0, 0, [UIntPtr]::Zero)
$fgThread = [TDWin]::GetWindowThreadProcessId([TDWin]::GetForegroundWindow(), [IntPtr]::Zero)
$me = [TDWin]::GetCurrentThreadId()
$attached = $false
if ($fgThread -ne 0 -and $fgThread -ne $me) { $attached = [TDWin]::AttachThreadInput($me, $fgThread, $true) }
[TDWin]::BringWindowToTop($h) | Out-Null
[TDWin]::SetForegroundWindow($h) | Out-Null
if ($attached) { [TDWin]::AttachThreadInput($me, $fgThread, $false) | Out-Null }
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

function runOut(command: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true });
    let out = '';
    let err = '';
    child.stdout?.on('data', (d) => (out += String(d)));
    child.stderr?.on('data', (d) => (err += String(d)));
    child.on('error', reject);
    child.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(err.trim() || `Exit code ${code}`))));
  });
}

export interface BrowserInfo {
  name: string;
  path: string;
}

const BROWSERS_SCRIPT = String.raw`
$roots = 'HKCU:\Software\Clients\StartMenuInternet', 'HKLM:\SOFTWARE\Clients\StartMenuInternet', 'HKLM:\SOFTWARE\WOW6432Node\Clients\StartMenuInternet'
$list = foreach ($r in $roots) {
  Get-ChildItem $r -ErrorAction SilentlyContinue | ForEach-Object {
    $name = (Get-ItemProperty $_.PSPath -ErrorAction SilentlyContinue).'(default)'
    $cmd = (Get-ItemProperty (Join-Path $_.PSPath 'shell\open\command') -ErrorAction SilentlyContinue).'(default)'
    if ($cmd) {
      if ($cmd -match '"([^"]+\.exe)"') { $exe = $Matches[1] } elseif ($cmd -match '^(\S+\.exe)') { $exe = $Matches[1] } else { $exe = $null }
      if ($exe -and (Test-Path $exe)) { [pscustomobject]@{ name = $(if ($name) { $name } else { $_.PSChildName }); path = $exe } }
    }
  }
}
@($list | Sort-Object path -Unique) | ConvertTo-Json -Compress
`;

let browserCache: { at: number; list: BrowserInfo[] } | null = null;

/** Browsers installed on this PC (as Windows lists them under "Default apps"). */
export async function listBrowsers(): Promise<BrowserInfo[]> {
  if (process.platform !== 'win32') return [];
  if (browserCache && Date.now() - browserCache.at < 60_000) return browserCache.list;
  try {
    const out = (await runOut('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', BROWSERS_SCRIPT])).trim();
    const parsed = out ? JSON.parse(out) : [];
    const list = (Array.isArray(parsed) ? parsed : [parsed])
      .filter((b) => b && typeof b.path === 'string' && typeof b.name === 'string')
      .map((b) => ({ name: String(b.name), path: String(b.path) }));
    browserCache = { at: Date.now(), list };
    return list;
  } catch (err) {
    logger.warn('browsers', `Could not list browsers: ${(err as Error).message}`);
    return [];
  }
}

/**
 * Opens a web address. browserPath picks a specific installed browser ('' = the Windows default).
 * Only browsers Windows itself lists as installed are ever started, so an imported profile
 * can't use this to run some other program.
 */
export async function openUrl(url: string, browserPath = ''): Promise<void> {
  const trimmed = (url ?? '').trim();
  if (!isSafeUrl(trimmed)) {
    throw new Error(`"${trimmed || 'empty'}" is not a URL TropDeck will open.`);
  }
  const wanted = (browserPath ?? '').trim();
  if (wanted && process.platform === 'win32' && /^https?:/i.test(trimmed)) {
    const known = (await listBrowsers()).find((b) => b.path.toLowerCase() === wanted.toLowerCase());
    if (known) {
      const child = spawn(known.path, [trimmed], { detached: true, stdio: 'ignore', windowsHide: false });
      child.on('error', (err) => logger.error('url', `${known.name}: ${err.message}`));
      child.unref();
      bringToFront(processNameOf(known.path));
      return;
    }
    logger.warn('url', `The chosen browser (${wanted}) is not installed any more, so the default browser is used.`);
  }
  await shell.openExternal(trimmed);
  // Web links open in the default browser; mailto: and other app links in their own app.
  if (/^https?:/i.test(trimmed)) bringToFront('::browser');
}

export async function launchTarget(
  target: string,
  args: string,
  kind: 'auto' | 'shell' | 'process',
  appName = ''
): Promise<void> {
  const path = (target ?? '').trim();
  if (!path) throw new Error('This action has no file or program selected.');

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(path) || path.startsWith('mailto:')) {
    await openUrl(path);
    return;
  }

  // Start-menu and Microsoft Store apps: shell:AppsFolder\<AppID>, started through Explorer.
  if (path.toLowerCase().startsWith(APPS_FOLDER.toLowerCase())) {
    const id = appIdOf(path);
    if (!id) throw new Error('This app link looks damaged. Pick the app from the list again.');
    if (process.platform !== 'win32') throw new Error('Start-menu apps can only be opened on Windows.');
    const child = spawn('explorer.exe', [`${APPS_FOLDER}${id}`], { detached: true, stdio: 'ignore', windowsHide: false });
    child.on('error', (err) => logger.error('launch', `${id}: ${err.message}`));
    child.unref();
    if (appName) bringToFront(processGuess(appName), 1500);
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

// ---- media and volume keys ---------------------------------------------------------

const MEDIA_XDOTOOL: Record<MediaCommand, string> = {
  playPause: 'XF86AudioPlay',
  next: 'XF86AudioNext',
  previous: 'XF86AudioPrev',
  stop: 'XF86AudioStop',
  mute: 'XF86AudioMute',
  volumeDown: 'XF86AudioLowerVolume',
  volumeUp: 'XF86AudioRaiseVolume'
};

/** Presses a media key, the same as the play/pause or volume keys on a keyboard. One volume step is 2%. */
export async function sendMediaKey(command: MediaCommand, steps = 1): Promise<void> {
  if (!(command in MEDIA_XDOTOOL)) throw new Error(`Unknown media command "${command}".`);
  const times = mediaPresses(command, steps);
  if (process.platform === 'win32') {
    await powershell(mediaScript(command, steps));
  } else if (process.platform === 'linux') {
    await run('xdotool', ['key', '--repeat', String(times), MEDIA_XDOTOOL[command]]).catch(() => {
      throw new Error('Media keys on Linux need xdotool. Install it with your package manager.');
    });
  } else {
    throw new Error('Media keys are only supported on Windows and Linux for now.');
  }
}

// ---- PC & Windows -------------------------------------------------------------------
function startDetached(command: string, args: string[] = []): void {
  const child = spawn(command, args, { detached: true, stdio: 'ignore', windowsHide: false });
  child.on('error', (err) => logger.error('system', `${command}: ${err.message}`));
  child.unref();
}

/** Small everyday Windows actions: screenshot, show desktop, lock and a few built-in apps. */
export async function runSystemCommand(command: SystemCommand): Promise<void> {
  if (process.platform !== 'win32') throw new Error('These PC actions are only available on Windows.');
  switch (command) {
    case 'screenshot':
      await shell.openExternal('ms-screenclip:'); // the Snipping Tool overlay, same as Win+Shift+S
      return;
    case 'showDesktop':
      await powershell('(New-Object -ComObject Shell.Application).ToggleDesktop()');
      return;
    case 'lockPc':
      startDetached('rundll32.exe', ['user32.dll,LockWorkStation']);
      return;
    case 'taskManager':
      startDetached('taskmgr.exe');
      return;
    case 'calculator':
      startDetached('calc.exe');
      return;
    case 'explorer':
      startDetached('explorer.exe');
      bringToFront('explorer', 900);
      return;
    case 'settings':
      await shell.openExternal('ms-settings:');
      return;
    default:
      throw new Error(`Unknown PC action "${String(command)}".`);
  }
}

/** Writes a counter's text to its .txt file (only full paths ending in .txt are allowed). */
export async function writeTextFile(path: string, text: string): Promise<void> {
  const safe = textFilePath(path);
  if (!safe) throw new Error('Counters can only write to a .txt file. Pick the file again.');
  await writeFile(safe, String(text ?? '').slice(0, 2000), 'utf8');
}

// ---- Start-menu apps (incl. Microsoft Store) ------------------------------------------
export interface StartApp {
  name: string;
  appId: string;
}

const APPS_SCRIPT = String.raw`
$apps = $null
if (Get-Command Get-StartApps -ErrorAction SilentlyContinue) {
  $apps = Get-StartApps | ForEach-Object { [pscustomobject]@{ name = $_.Name; appId = $_.AppID } }
} else {
  $folder = (New-Object -ComObject Shell.Application).NameSpace('shell:::{4234d49b-0245-4df3-b780-3893943456e1}')
  $apps = $folder.Items() | ForEach-Object { [pscustomobject]@{ name = $_.Name; appId = $_.Path } }
}
@($apps | Where-Object { $_.name -and $_.appId } | Sort-Object name -Unique) | ConvertTo-Json -Compress
`;

let appsCache: { at: number; list: StartApp[] } | null = null;

/** Every app in the Start menu, Microsoft Store apps included (Windows only). */
export async function listStartApps(): Promise<StartApp[]> {
  if (process.platform !== 'win32') return [];
  if (appsCache && Date.now() - appsCache.at < 60_000) return appsCache.list;
  const out = (await runOut('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-Command', APPS_SCRIPT])).trim();
  const parsed = out ? JSON.parse(out) : [];
  const list = (Array.isArray(parsed) ? parsed : [parsed])
    .filter((a) => a && typeof a.name === 'string' && typeof a.appId === 'string' && appIdOf(APPS_FOLDER + a.appId))
    .map((a) => ({ name: String(a.name), appId: String(a.appId) }));
  appsCache = { at: Date.now(), list };
  return list;
}
