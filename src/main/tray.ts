import { BrowserWindow, Menu, Tray, app, nativeImage } from 'electron';
import { TRAY_ICON_BASE64 } from './trayIcon';
import { logger } from './logger';

let tray: Tray | null = null;
let profileName = '';

export function createTray(getWindow: () => BrowserWindow | null, onCommand: (cmd: string) => void) {
  if (tray) return tray;
  try {
    const image = nativeImage.createFromBuffer(Buffer.from(TRAY_ICON_BASE64, 'base64'));
    tray = new Tray(image);
    tray.setToolTip('TropDeck');
    tray.on('click', () => {
      const win = getWindow();
      if (!win) return;
      if (win.isVisible() && !win.isMinimized()) win.hide();
      else showWindow(win);
    });
    rebuildMenu(getWindow, onCommand);
    logger.info('tray', 'Tray icon created.');
  } catch (err) {
    logger.error('tray', `Tray icon unavailable: ${String(err)}`);
  }
  return tray;
}

export function setTrayProfile(name: string, getWindow: () => BrowserWindow | null, onCommand: (c: string) => void) {
  profileName = name;
  if (tray) rebuildMenu(getWindow, onCommand);
}

function showWindow(win: BrowserWindow) {
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function rebuildMenu(getWindow: () => BrowserWindow | null, onCommand: (cmd: string) => void) {
  if (!tray) return;
  const menu = Menu.buildFromTemplate([
    { label: profileName ? `Profile: ${profileName}` : 'TropDeck', enabled: false },
    { type: 'separator' },
    {
      label: 'Show TropDeck',
      click: () => {
        const win = getWindow();
        if (win) showWindow(win);
      }
    },
    { label: 'Hide TropDeck', click: () => getWindow()?.hide() },
    { type: 'separator' },
    { label: 'Stop all sounds', click: () => onCommand('stopAllSounds') },
    { label: 'Stop running macro', click: () => onCommand('stopMacro') },
    { label: 'Reconnect to OBS', click: () => onCommand('reconnectObs') },
    { type: 'separator' },
    { label: 'Settings…', click: () => onCommand('openSettings') },
    { label: 'Soundboard…', click: () => onCommand('openSoundboard') },
    { type: 'separator' },
    {
      label: 'Quit TropDeck',
      click: () => {
        app.quit();
      }
    }
  ]);
  tray.setContextMenu(menu);
}

export function destroyTray() {
  tray?.destroy();
  tray = null;
}
