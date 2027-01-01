// In-app updates from GitHub Releases (febolukbasi/TropDeck).
// The installed version (TropDeck-x.y.z-x64.exe installer) updates itself: check, download, restart.
// The portable .exe can't replace itself, so it only finds the new version and opens the download page.
import { app, BrowserWindow, ipcMain, shell } from 'electron';
import { autoUpdater } from 'electron-updater';
import { logger } from './logger';
import { store } from './store';

export const RELEASES_URL = 'https://github.com/febolukbasi/TropDeck/releases/latest';

export type UpdateState =
  | { status: 'idle'; version: string }
  | { status: 'checking'; version: string }
  | { status: 'latest'; version: string }
  | { status: 'available'; version: string; next: string; portable: boolean }
  | { status: 'downloading'; version: string; next: string; percent: number }
  | { status: 'ready'; version: string; next: string }
  | { status: 'unsupported'; version: string; reason: string }
  | { status: 'error'; version: string; message: string };

const isPortable = () => Boolean(process.env.PORTABLE_EXECUTABLE_DIR);

let state: UpdateState = { status: 'idle', version: app.getVersion() };
let getWin: () => BrowserWindow | null = () => null;

function set(next: UpdateState) {
  state = next;
  const win = getWin();
  if (win && !win.isDestroyed()) win.webContents.send('update:state', state);
}

async function check(): Promise<UpdateState> {
  const version = app.getVersion();
  if (!app.isPackaged) {
    set({ status: 'unsupported', version, reason: 'Updates only work in the built app, not in dev mode.' });
    return state;
  }
  if (state.status === 'checking' || state.status === 'downloading') return state;
  set({ status: 'checking', version });
  try {
    // Test versions are GitHub pre-releases (e.g. 1.4.4-beta.1) with a beta.yml. On the 'beta' channel
    // electron-updater picks the newest release and, for a normal release, falls back to its latest.yml.
    const test = store.isLoaded() && store.get().settings.general.testVersions;
    autoUpdater.allowPrerelease = test;
    autoUpdater.channel = test ? 'beta' : 'latest';
    autoUpdater.allowDowngrade = false;
    const result = await autoUpdater.checkForUpdates();
    const next = result?.updateInfo?.version;
    if (result && next && result.isUpdateAvailable !== false && next !== version) {
      set({ status: 'available', version, next, portable: isPortable() });
    } else {
      set({ status: 'latest', version });
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.warn('update', `Check failed: ${message}`);
    set({ status: 'error', version, message: 'Could not reach GitHub. Check your internet and try again.' });
  }
  return state;
}

export function setupUpdater(getWindow: () => BrowserWindow | null) {
  getWin = getWindow;
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.logger = {
    info: (m: unknown) => logger.info('update', String(m)),
    warn: (m: unknown) => logger.warn('update', String(m)),
    error: (m: unknown) => logger.error('update', String(m)),
    debug: () => undefined
  } as never;

  autoUpdater.on('download-progress', (p) => {
    if (state.status === 'downloading') set({ ...state, percent: Math.round(p.percent) });
  });
  autoUpdater.on('update-downloaded', (info) => {
    set({ status: 'ready', version: app.getVersion(), next: info.version });
  });
  autoUpdater.on('error', (err) => {
    if (state.status === 'downloading') {
      logger.warn('update', `Download failed: ${err?.message ?? err}`);
      set({ status: 'error', version: app.getVersion(), message: 'The download failed. Try again in a moment.' });
    }
  });

  ipcMain.handle('update:state', () => state);
  ipcMain.handle('update:check', () => check());
  ipcMain.handle('update:download', async () => {
    if (state.status !== 'available') return state;
    if (state.portable) {
      void shell.openExternal(RELEASES_URL);
      return state;
    }
    set({ status: 'downloading', version: state.version, next: state.next, percent: 0 });
    try {
      await autoUpdater.downloadUpdate();
    } catch {
      /* reported through the 'error' event */
    }
    return state;
  });
  ipcMain.handle('update:install', () => {
    if (state.status === 'ready') setImmediate(() => autoUpdater.quitAndInstall(true, true)); // silent: no installer wizard, reopens by itself
  });
  ipcMain.handle('update:openReleases', () => shell.openExternal(RELEASES_URL));

  // Quiet check a few seconds after start-up; the app shows a small "Update" pill if there is one.
  setTimeout(() => void check(), 8000);
}

/** Lets the tray / main code know an update is waiting, so closing from the tray can install it. */
export const updateReady = () => state.status === 'ready';
