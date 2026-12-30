import type { UpdateState } from './updater';
import { contextBridge, ipcRenderer } from 'electron';
import type {
  MediaCommand,
  SystemCommand,
  ActionConfigMap,
  AppData,
  AppSettings,
  HotkeyReport,
  LogEntry,
  ObsSettings,
  ObsState,
  Profile,
  Result
} from '../shared/types';

const api = {
  data: {
    load: (): Promise<AppData> => ipcRenderer.invoke('data:load'),
    save: (data: AppData): Promise<Result> => ipcRenderer.invoke('data:save', data),
    backup: (label?: string): Promise<Result<string>> => ipcRenderer.invoke('data:backup', label),
    listBackups: (): Promise<string[]> => ipcRenderer.invoke('data:listBackups'),
    restore: (file: string): Promise<Result<AppData>> => ipcRenderer.invoke('data:restore', file),
    exportProfile: (profile: Profile): Promise<Result<string>> =>
      ipcRenderer.invoke('data:exportProfile', profile),
    importProfile: (): Promise<Result<{ profile: Profile; risk: { type: string; count: number }[] }>> =>
      ipcRenderer.invoke('data:importProfile'),
    exportAll: (): Promise<Result<string>> => ipcRenderer.invoke('data:exportAll'),
    storageDir: (): Promise<string> => ipcRenderer.invoke('data:storageDir'),
    openStorageDir: (): Promise<void> => ipcRenderer.invoke('data:openStorageDir')
  },
  dialog: {
    pickAudio: (): Promise<string[]> => ipcRenderer.invoke('dialog:pickAudio'),
    pickImage: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickImage'),
    pickFile: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickFile'),
    pickFolder: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickFolder'),
    pickTextFile: (): Promise<string | null> => ipcRenderer.invoke('dialog:pickTextFile'),
    confirm: (opts: { title: string; message: string; detail?: string; danger?: boolean }): Promise<boolean> =>
      ipcRenderer.invoke('dialog:confirm', opts),
    message: (opts: { title: string; message: string; detail?: string }): Promise<void> =>
      ipcRenderer.invoke('dialog:message', opts)
  },
  obs: {
    connect: (settings: ObsSettings): Promise<ObsState> => ipcRenderer.invoke('obs:connect', settings),
    disconnect: (): Promise<ObsState> => ipcRenderer.invoke('obs:disconnect'),
    state: (): Promise<ObsState> => ipcRenderer.invoke('obs:state'),
    refresh: (): Promise<ObsState> => ipcRenderer.invoke('obs:refresh'),
    run: (config: ActionConfigMap['obs']): Promise<Result> => ipcRenderer.invoke('obs:run', config),
    test: (settings: ObsSettings): Promise<Result<string>> => ipcRenderer.invoke('obs:test', settings),
    onState: (cb: (state: ObsState) => void) => {
      const handler = (_e: unknown, state: ObsState) => cb(state);
      ipcRenderer.on('obs:state', handler);
      return () => {
        ipcRenderer.removeListener('obs:state', handler);
      };
    }
  },
  system: {
    sendCombo: (combo: string, repeat: number, blurFirst: boolean): Promise<Result> =>
      ipcRenderer.invoke('sys:sendCombo', { combo, repeat, blurFirst }),
    clipboard: (mode: string, text: string, blurFirst: boolean): Promise<Result> =>
      ipcRenderer.invoke('sys:clipboard', { mode, text, blurFirst }),
    openUrl: (url: string, browser = ''): Promise<Result> => ipcRenderer.invoke('sys:openUrl', url, browser),
    browsers: (): Promise<{ name: string; path: string }[]> => ipcRenderer.invoke('sys:browsers'),
    media: (command: MediaCommand, steps = 1): Promise<Result> => ipcRenderer.invoke('sys:media', { command, steps }),
    command: (command: SystemCommand): Promise<Result> => ipcRenderer.invoke('sys:command', command),
    writeText: (path: string, text: string): Promise<Result> => ipcRenderer.invoke('sys:writeText', { path, text }),
    launch: (target: string, args: string, kind: string, appName = ''): Promise<Result> =>
      ipcRenderer.invoke('sys:launch', { target, args, kind, appName }),
    apps: (): Promise<{ ok: boolean; apps: { name: string; appId: string }[]; error?: string }> => ipcRenderer.invoke('sys:apps'),
    fileExists: (path: string): Promise<boolean> => ipcRenderer.invoke('sys:fileExists', path),
    mediaUrl: (path: string): string =>
      `tropdeck://media/${encodeURIComponent(path)}`,
    platform: process.platform
  },
  hardware: {
    saveFirmware: (content: string): Promise<Result<string>> => ipcRenderer.invoke('hw:saveFirmware', content)
  },
  hotkeys: {
    apply: (profile: Profile | null): Promise<HotkeyReport[]> =>
      ipcRenderer.invoke('hotkeys:apply', profile),
    onTrigger: (cb: (buttonId: string) => void) => {
      const handler = (_e: unknown, id: string) => cb(id);
      ipcRenderer.on('hotkey:trigger', handler);
      return () => {
        ipcRenderer.removeListener('hotkey:trigger', handler);
      };
    }
  },
  app: {
    applySettings: (settings: AppSettings): Promise<Result> =>
      ipcRenderer.invoke('app:applySettings', settings),
    setTrayProfile: (name: string): Promise<void> => ipcRenderer.invoke('app:trayProfile', name),
    version: (): Promise<string> => ipcRenderer.invoke('app:version'),
    quit: (): Promise<void> => ipcRenderer.invoke('app:quit'),
    hide: (): Promise<void> => ipcRenderer.invoke('app:hide'),
    onTrayCommand: (cb: (command: string) => void) => {
      const handler = (_e: unknown, command: string) => cb(command);
      ipcRenderer.on('tray:command', handler);
      return () => {
        ipcRenderer.removeListener('tray:command', handler);
      };
    }
  },
  update: {
    state: (): Promise<UpdateState> => ipcRenderer.invoke('update:state'),
    check: (): Promise<UpdateState> => ipcRenderer.invoke('update:check'),
    download: (): Promise<UpdateState> => ipcRenderer.invoke('update:download'),
    install: (): Promise<void> => ipcRenderer.invoke('update:install'),
    openReleases: (): Promise<void> => ipcRenderer.invoke('update:openReleases'),
    onState: (cb: (state: UpdateState) => void) => {
      const handler = (_e: unknown, state: UpdateState) => cb(state);
      ipcRenderer.on('update:state', handler);
      return () => {
        ipcRenderer.removeListener('update:state', handler);
      };
    }
  },
  logs: {
    get: (): Promise<LogEntry[]> => ipcRenderer.invoke('logs:get'),
    write: (level: string, scope: string, message: string): Promise<void> =>
      ipcRenderer.invoke('logs:write', { level, scope, message }),
    export: (): Promise<Result<string>> => ipcRenderer.invoke('logs:export'),
    openFolder: (): Promise<void> => ipcRenderer.invoke('logs:openFolder'),
    onEntry: (cb: (entry: LogEntry) => void) => {
      const handler = (_e: unknown, entry: LogEntry) => cb(entry);
      ipcRenderer.on('log:entry', handler);
      return () => {
        ipcRenderer.removeListener('log:entry', handler);
      };
    }
  }
};

export type TropDeckApi = typeof api;

contextBridge.exposeInMainWorld('tropdeck', api);
