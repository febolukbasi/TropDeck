import { BrowserWindow, app, dialog, ipcMain, shell } from 'electron';
import { copyFile, writeFile, readFile, access } from 'node:fs/promises';
import { join } from 'node:path';
import { AppData, AppSettings, ObsSettings, Profile, Result } from '../shared/types';
import {
  buildProfileExport,
  parseProfileImport,
  summarizeProfileRisk,
  sanitizeSettings,
  ValidationError
} from '../shared/validate';
import { store } from './store';
import { logger } from './logger';
import { obsManager } from './obs';
import { hotkeyManager } from './hotkeys';
import {
  clearClipboard,
  copyText,
  launchTarget,
  listBrowsers,
  listStartApps,
  openUrl,
  runSystemCommand,
  writeTextFile,
  sendMediaKey,
  pasteClipboard,
  sendCombo,
  typeText
} from './system';
import { logDir, logFile, userDir } from './paths';

const ok = <T>(data?: T): Result<T> => ({ ok: true, data });
const fail = (error: unknown): Result<never> => ({
  ok: false,
  error: error instanceof Error ? error.message : String(error)
});

/** Gives focus back to the app the user was actually using before sending keystrokes. */
async function blurMainWindow(win: BrowserWindow | null) {
  if (!win || !win.isFocused()) return;
  win.blur();
  await new Promise((r) => setTimeout(r, 140));
}

export function registerIpc(getWindow: () => BrowserWindow | null, setTrayProfile: (n: string) => void) {
  ipcMain.handle('data:load', async () => (store.isLoaded() ? store.get() : store.load()));

  ipcMain.handle('data:save', async (_e, data: AppData) => {
    try {
      await store.save(data);
      return ok();
    } catch (err) {
      logger.error('ipc', err);
      return fail(err);
    }
  });

  ipcMain.handle('data:backup', async (_e, label?: string) => {
    try {
      return ok(await store.backup(label || 'manual'));
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('data:listBackups', () => store.listBackups());

  ipcMain.handle('data:restore', async (_e, file: string) => {
    try {
      return ok(await store.restore(file));
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('data:exportProfile', async (_e, profile: Profile) => {
    try {
      const win = getWindow();
      const safeName = (profile?.name || 'profile').replace(/[^\w\- ]+/g, '_');
      const result = await dialog.showSaveDialog(win!, {
        title: 'Export profile',
        defaultPath: `${safeName}.tropdeck.json`,
        filters: [{ name: 'TropDeck profile', extensions: ['json'] }]
      });
      if (result.canceled || !result.filePath) return fail('Export cancelled.');
      await writeFile(result.filePath, JSON.stringify(buildProfileExport(profile), null, 2), 'utf8');
      logger.info('export', `Profile "${profile.name}" exported.`);
      return ok(result.filePath);
    } catch (err) {
      logger.error('export', err);
      return fail(err);
    }
  });

  ipcMain.handle('data:importProfile', async () => {
    try {
      const win = getWindow();
      const result = await dialog.showOpenDialog(win!, {
        title: 'Import profile',
        properties: ['openFile'],
        filters: [{ name: 'TropDeck profile', extensions: ['json'] }]
      });
      if (result.canceled || result.filePaths.length === 0) return fail('Import cancelled.');
      const text = await readFile(result.filePaths[0], 'utf8');
      const profile = parseProfileImport(text);
      logger.info('import', `Profile "${profile.name}" read and validated.`);
      return ok({ profile, risk: summarizeProfileRisk(profile) });
    } catch (err) {
      const message =
        err instanceof ValidationError
          ? `This profile could not be imported: ${err.message}`
          : 'This profile could not be imported because the file is invalid or corrupted.';
      logger.error('import', err);
      return { ok: false, error: message } as Result<never>;
    }
  });

  ipcMain.handle('data:exportAll', async () => {
    try {
      const win = getWindow();
      const result = await dialog.showSaveDialog(win!, {
        title: 'Export all TropDeck data',
        defaultPath: `tropdeck-backup-${new Date().toISOString().slice(0, 10)}.json`,
        filters: [{ name: 'JSON', extensions: ['json'] }]
      });
      if (result.canceled || !result.filePath) return fail('Export cancelled.');
      await writeFile(result.filePath, JSON.stringify(store.get(), null, 2), 'utf8');
      return ok(result.filePath);
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('data:storageDir', () => userDir());
  ipcMain.handle('data:openStorageDir', () => shell.openPath(userDir()));

  // ---- dialogs -------------------------------------------------------------
  ipcMain.handle('dialog:pickAudio', async () => {
    const win = getWindow();
    const res = await dialog.showOpenDialog(win!, {
      title: 'Add sounds',
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audio', extensions: ['mp3', 'wav', 'ogg', 'flac', 'm4a', 'aac', 'webm'] }]
    });
    return res.canceled ? [] : res.filePaths;
  });

  ipcMain.handle('dialog:pickImage', async () => {
    const win = getWindow();
    const res = await dialog.showOpenDialog(win!, {
      title: 'Choose a button image',
      properties: ['openFile'],
      filters: [{ name: 'Images', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'svg'] }]
    });
    return res.canceled ? null : res.filePaths[0] ?? null;
  });

  ipcMain.handle('dialog:pickFile', async () => {
    const win = getWindow();
    const res = await dialog.showOpenDialog(win!, {
      title: 'Choose a program or file',
      properties: ['openFile']
    });
    return res.canceled ? null : res.filePaths[0] ?? null;
  });

  ipcMain.handle('hw:saveFirmware', async (_e, content: string) => {
    const win = getWindow();
    const res = await dialog.showSaveDialog(win!, {
      title: 'Save the pad firmware - put it on the CIRCUITPY drive',
      defaultPath: 'code.py',
      filters: [{ name: 'CircuitPython code', extensions: ['py'] }]
    });
    if (res.canceled || !res.filePath) return { ok: false, error: 'cancelled' };
    try {
      await writeFile(res.filePath, String(content), 'utf8');
      logger.info('pad', `Firmware saved to ${res.filePath}`);
      return { ok: true, data: res.filePath };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  ipcMain.handle('dialog:pickFolder', async () => {
    const win = getWindow();
    const res = await dialog.showOpenDialog(win!, {
      title: 'Choose a folder',
      properties: ['openDirectory']
    });
    return res.canceled ? null : res.filePaths[0] ?? null;
  });

  ipcMain.handle('dialog:confirm', async (_e, opts) => {
    const win = getWindow();
    const res = await dialog.showMessageBox(win!, {
      type: opts?.danger ? 'warning' : 'question',
      buttons: ['Cancel', opts?.danger ? 'Delete' : 'Continue'],
      defaultId: 1,
      cancelId: 0,
      title: opts?.title ?? 'TropDeck',
      message: opts?.message ?? '',
      detail: opts?.detail
    });
    return res.response === 1;
  });

  ipcMain.handle('dialog:message', async (_e, opts) => {
    const win = getWindow();
    await dialog.showMessageBox(win!, {
      type: 'info',
      buttons: ['OK'],
      title: opts?.title ?? 'TropDeck',
      message: opts?.message ?? '',
      detail: opts?.detail
    });
  });

  // ---- OBS -----------------------------------------------------------------
  ipcMain.handle('obs:connect', (_e, settings: ObsSettings) => obsManager.connect(settings));
  ipcMain.handle('obs:disconnect', async () => {
    await obsManager.disconnect();
    return obsManager.getState();
  });
  ipcMain.handle('obs:state', () => obsManager.getState());
  ipcMain.handle('obs:refresh', () => obsManager.refresh());
  ipcMain.handle('obs:run', async (_e, config) => {
    try {
      await obsManager.run(config);
      return ok();
    } catch (err) {
      logger.error('obs', err);
      return fail(err);
    }
  });
  ipcMain.handle('obs:test', async (_e, settings: ObsSettings) => {
    const state = await obsManager.connect(settings);
    return state.status === 'connected'
      ? ok(`Connected. ${state.scenes.length} scenes found.`)
      : ({ ok: false, error: state.message } as Result<never>);
  });

  // ---- system --------------------------------------------------------------
  ipcMain.handle('sys:sendCombo', async (_e, { combo, repeat, blurFirst }) => {
    try {
      if (blurFirst) await blurMainWindow(getWindow());
      await sendCombo(String(combo), Number(repeat) || 1);
      return ok();
    } catch (err) {
      logger.error('keyboard', err);
      return fail(err);
    }
  });

  ipcMain.handle('sys:clipboard', async (_e, { mode, text, blurFirst }) => {
    try {
      switch (mode) {
        case 'copy':
          copyText(String(text ?? ''));
          break;
        case 'clear':
          clearClipboard();
          break;
        case 'paste':
          copyText(String(text ?? ''));
          if (blurFirst) await blurMainWindow(getWindow());
          await pasteClipboard();
          break;
        case 'type':
          if (blurFirst) await blurMainWindow(getWindow());
          await typeText(String(text ?? ''));
          break;
        default:
          throw new Error(`Unknown clipboard mode "${mode}".`);
      }
      return ok();
    } catch (err) {
      logger.error('clipboard', err);
      return fail(err);
    }
  });

  ipcMain.handle('sys:openUrl', async (_e, url: string, browser?: string) => {
    try {
      // '' on the button = follow the app setting; '::default' = Windows default browser.
      const choice = typeof browser === 'string' ? browser : '';
      const path = choice === '::default' ? '' : choice || store.get().settings.general.browser;
      await openUrl(url, path);
      return ok();
    } catch (err) {
      logger.error('url', err);
      return fail(err);
    }
  });

  ipcMain.handle('sys:browsers', () => listBrowsers());

  ipcMain.handle('sys:apps', async () => {
    try {
      return { ok: true, apps: await listStartApps() };
    } catch (err) {
      logger.warn('apps', (err as Error).message);
      return { ok: false, apps: [], error: (err as Error).message };
    }
  });

  ipcMain.handle('sys:command', async (_e, command) => {
    try {
      await runSystemCommand(command);
      return ok();
    } catch (err) {
      logger.error('system', err);
      return fail(err);
    }
  });

  ipcMain.handle('sys:writeText', async (_e, { path, text }) => {
    try {
      await writeTextFile(String(path ?? ''), String(text ?? ''));
      return ok();
    } catch (err) {
      logger.error('counter', err);
      return fail(err);
    }
  });

  ipcMain.handle('dialog:pickTextFile', async () => {
    const win = getWindow();
    const res = await dialog.showSaveDialog(win!, {
      title: 'Where should the counter be saved? (Use this file in an OBS Text source)',
      defaultPath: 'counter.txt',
      filters: [{ name: 'Text file', extensions: ['txt'] }]
    });
    return res.canceled || !res.filePath ? null : res.filePath;
  });

  ipcMain.handle('sys:media', async (_e, { command, steps }) => {
    try {
      await sendMediaKey(command, Number(steps) || 1);
      return ok();
    } catch (err) {
      logger.error('media', err);
      return fail(err);
    }
  });

  ipcMain.handle('sys:launch', async (_e, { target, args, kind, appName }) => {
    try {
      await launchTarget(String(target ?? ''), String(args ?? ''), kind, String(appName ?? ''));
      return ok();
    } catch (err) {
      logger.error('launch', err);
      return fail(err);
    }
  });

  ipcMain.handle('sys:fileExists', async (_e, path: string) => {
    if (!path) return false;
    return access(path)
      .then(() => true)
      .catch(() => false);
  });

  // ---- hotkeys -------------------------------------------------------------
  ipcMain.handle('hotkeys:apply', (_e, profile: Profile | null) =>
    hotkeyManager.apply(profile ?? undefined)
  );

  // ---- app -----------------------------------------------------------------
  ipcMain.handle('app:applySettings', (_e, raw: AppSettings) => {
    try {
      const settings = sanitizeSettings(raw);
      if (app.isPackaged) {
        app.setLoginItemSettings({
          openAtLogin: settings.general.startWithOS,
          args: settings.general.startMinimized ? ['--start-minimized'] : []
        });
      }
      obsManager.configure(settings.obs);
      return ok();
    } catch (err) {
      return fail(err);
    }
  });

  ipcMain.handle('app:trayProfile', (_e, name: string) => setTrayProfile(String(name ?? '')));
  ipcMain.handle('app:version', () => app.getVersion());
  ipcMain.handle('app:quit', () => {
    app.quit();
  });
  ipcMain.handle('app:hide', () => getWindow()?.hide());

  // ---- logs ----------------------------------------------------------------
  ipcMain.handle('logs:get', () => logger.entries);
  ipcMain.handle('logs:write', (_e, { level, scope, message }) => {
    const fn = level === 'error' ? logger.error : level === 'warn' ? logger.warn : logger.info;
    fn.call(logger, String(scope ?? 'app'), String(message ?? ''));
  });
  ipcMain.handle('logs:export', async () => {
    try {
      const win = getWindow();
      const res = await dialog.showSaveDialog(win!, {
        title: 'Export log',
        defaultPath: `tropdeck-log-${new Date().toISOString().slice(0, 10)}.log`,
        filters: [{ name: 'Log', extensions: ['log', 'txt'] }]
      });
      if (res.canceled || !res.filePath) return fail('Export cancelled.');
      await copyFile(logFile(), res.filePath).catch(async () => {
        await writeFile(res.filePath!, logger.entries.map(formatEntry).join('\n'), 'utf8');
      });
      return ok(res.filePath);
    } catch (err) {
      return fail(err);
    }
  });
  ipcMain.handle('logs:openFolder', () => shell.openPath(join(logDir())));
}

function formatEntry(e: { ts: number; level: string; scope: string; message: string }) {
  return `${new Date(e.ts).toISOString()} ${e.level.toUpperCase()} [${e.scope}] ${e.message}`;
}
