import { BrowserWindow, app, net, protocol, shell } from 'electron';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { store } from './store';
import { logger } from './logger';
import { obsManager } from './obs';
import { hotkeyManager } from './hotkeys';
import { registerIpc } from './ipc';
import { createTray, destroyTray, setTrayProfile } from './tray';
import { setupUpdater } from './updater';

const DEV_SERVER = process.env.VITE_DEV_SERVER_URL;
let mainWindow: BrowserWindow | null = null;
let quitting = false;

const getWindow = () => mainWindow;

/** Lets the renderer read user-chosen audio and image files without disabling web security. */
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'tropdeck',
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true }
  }
]);

function registerMediaProtocol() {
  protocol.handle('tropdeck', (request) => {
    try {
      const url = new URL(request.url);
      const raw = decodeURIComponent(url.pathname.replace(/^\//, ''));
      if (!raw) return new Response('Not found', { status: 404 });
      return net.fetch(pathToFileURL(raw).toString());
    } catch (err) {
      logger.error('protocol', `Could not serve media: ${String(err)}`);
      return new Response('Not found', { status: 404 });
    }
  });
}

function createWindow() {
  const settings = store.get().settings;
  mainWindow = new BrowserWindow({
    width: 1240,
    height: 900,
    minWidth: 940,
    minHeight: 640,
    show: false,
    backgroundColor: '#0e1215',
    title: 'TropDeck',
    autoHideMenuBar: true,
    icon: join(__dirname, '../icon.png'),
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      spellcheck: false
    }
  });

  allowPadSerial(mainWindow);

  const startMinimized =
    settings.general.startMinimized || process.argv.includes('--start-minimized');

  mainWindow.once('ready-to-show', () => {
    if (startMinimized) {
      if (settings.general.minimizeToTray) mainWindow?.hide();
      else mainWindow?.minimize();
    } else {
      mainWindow?.show();
    }
  });

  mainWindow.on('close', (event) => {
    const current = store.get().settings.general;
    if (!quitting && current.closeToTray) {
      event.preventDefault();
      mainWindow?.hide();
    }
  });

  mainWindow.on('minimize', () => {
    if (store.get().settings.general.minimizeToTray) mainWindow?.hide();
  });

  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  // External links open in the real browser, never inside the app shell.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/i.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });

  if (DEV_SERVER) {
    void mainWindow.loadURL(DEV_SERVER);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    void mainWindow.loadFile(join(__dirname, '../renderer/index.html'));
  }
}

/** USB vendor IDs CircuitPython uses on a Pico (Adafruit, Raspberry Pi), decimal and hex forms. */
const PAD_VENDORS = new Set(['9114', '239a', '0x239a', '11914', '2e8a', '0x2e8a']);
const isPadPort = (vendorId?: string) => Boolean(vendorId && PAD_VENDORS.has(vendorId.toLowerCase()));

/**
 * Lets the renderer talk to the TropDeck pad through Web Serial. The port picker is
 * answered automatically with the first Pico found, so the user never sees a chooser,
 * and only Pico serial ports are ever granted.
 */
type PortInfo = { portId: string; portName?: string; displayName?: string; vendorId?: string; productId?: string };
const PAD_NAME = /circuitpython|pico|rp2040|rp2350/i;
const looksLikePad = (p: PortInfo) => isPadPort(p.vendorId) || PAD_NAME.test(p.displayName ?? '');
const describePorts = (list: PortInfo[]) =>
  list.length
    ? list.map((p) => `${p.portName ?? '?'} "${p.displayName ?? ''}" vid=${p.vendorId ?? '-'} pid=${p.productId ?? '-'}`).join('; ')
    : 'none';

function allowPadSerial(win: BrowserWindow) {
  const ses = win.webContents.session;
  ses.on('select-serial-port', (event, portList, _webContents, callback) => {
    event.preventDefault();
    const list = portList as PortInfo[];
    logger.info('pad', `Serial ports seen: ${describePorts(list)}`);
    const now = list.find(looksLikePad) ?? (list.length === 1 ? list[0] : undefined);
    if (now) {
      callback(now.portId);
      return;
    }
    // On Windows the list is often still empty here; ports arrive a moment later.
    let done = false;
    const finish = (id: string) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      ses.removeListener('serial-port-added', onAdded);
      if (!id) logger.warn('pad', 'No pad found among the serial ports.');
      callback(id);
    };
    const onAdded = (_e: unknown, port: PortInfo) => {
      logger.info('pad', `Serial port added: ${describePorts([port])}`);
      if (looksLikePad(port)) finish(port.portId);
    };
    ses.on('serial-port-added', onAdded as never);
    const timer = setTimeout(() => finish(''), 5000);
  });
  // Serial needs an explicit yes; everything else keeps Electron's default (allow), which
  // audio output selection relies on. The app only ever opens the port picked above.
  ses.setPermissionCheckHandler(() => true);
  ses.setDevicePermissionHandler((details) => details.deviceType === 'serial');
}

function sendToRenderer(channel: string, payload?: unknown) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.show();
      mainWindow.focus();
    }
  });

  app.whenReady().then(async () => {
    registerMediaProtocol();
    await store.load();

    registerIpc(getWindow, (name) =>
      setTrayProfile(name, getWindow, (cmd) => sendToRenderer('tray:command', cmd))
    );

    hotkeyManager.onTrigger((buttonId) => sendToRenderer('hotkey:trigger', buttonId));
    obsManager.on('state', (state) => sendToRenderer('obs:state', state));
    logger.on('entry', (entry) => sendToRenderer('log:entry', entry));

    createWindow();
    createTray(getWindow, (cmd) => sendToRenderer('tray:command', cmd));
    setupUpdater(getWindow);

    const settings = store.get().settings;
    obsManager.configure(settings.obs);
    if (settings.obs.autoConnect) void obsManager.connect(settings.obs);

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) createWindow();
      else mainWindow?.show();
    });
  });

  app.on('before-quit', () => {
    quitting = true;
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin' && !store.get().settings.general.closeToTray) app.quit();
  });

  app.on('will-quit', async () => {
    hotkeyManager.unregisterAll();
    destroyTray();
    await obsManager.destroy();
    logger.info('app', 'TropDeck closed.');
  });
}

process.on('uncaughtException', (err) => {
  logger.error('main', `Unexpected error: ${err.message}`);
});
process.on('unhandledRejection', (reason) => {
  logger.error('main', `Unhandled promise: ${String(reason)}`);
});
