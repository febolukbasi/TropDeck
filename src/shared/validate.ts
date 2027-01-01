import {
  ACTION_DEFAULT_CONFIG,
  createButton,
  createPage,
  createProfile,
  defaultData,
  defaultSettings,
  structuredCloneSafe,
  uid
} from './defaults';
import {
  ActionType,
  ActivityEntry,
  AppData,
  AppSettings,
  DATA_VERSION,
  DeckAction,
  DeckButton,
  DeckPage,
  PressSource,
  CounterOp,
  MediaCommand,
  Profile,
  SystemCommand,
  SoundEntry
} from './types';

const ACTION_TYPES: ActionType[] = [
  'sound',
  'obs',
  'hotkey',
  'launch',
  'url',
  'clipboard',
  'delay',
  'navigate',
  'media',
  'system',
  'counter'
];

const SYSTEM_COMMANDS: SystemCommand[] = ['screenshot', 'showDesktop', 'lockPc', 'taskManager', 'calculator', 'explorer', 'settings'];
const COUNTER_OPS: CounterOp[] = ['add', 'subtract', 'reset', 'set'];

export function counterName(v: unknown): string {
  const s = typeof v === 'string' ? v.trim().slice(0, 40) : '';
  return s || 'Counter';
}

/** Counters may only write plain .txt files (given as a full path). */
export function textFilePath(v: unknown): string {
  const s = typeof v === 'string' ? v.trim().slice(0, 400) : '';
  return /^([a-z]:[\\/]|\/|\\\\)/i.test(s) && /\.txt$/i.test(s) ? s : '';
}

export function sanitizeCounters(raw: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!isObj(raw)) return out;
  for (const [k, v] of Object.entries(raw).slice(0, 200)) {
    const n = Number(v);
    if (Number.isFinite(n)) out[counterName(k)] = Math.max(-1e9, Math.min(1e9, Math.round(n)));
  }
  return out;
}

const MEDIA_COMMANDS: MediaCommand[] = ['playPause', 'next', 'previous', 'stop', 'volumeUp', 'volumeDown', 'mute'];

/** A browser choice: '' (follow the setting / Windows default), '::default' (buttons only) or a path to an .exe. */
function browserValue(v: unknown, allowDefaultToken: boolean): string {
  const s = typeof v === 'string' ? v.trim().slice(0, 400) : '';
  if (!s) return '';
  if (s === '::default') return allowDefaultToken ? s : '';
  return /\.exe$/i.test(s) ? s : '';
}

export const MAX_DELAY_MS = 10 * 60 * 1000; // 10 minutes, keeps a typo from hanging a macro forever
const MAX_GRID = 12;

const isObj = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

function str(v: unknown, fallback = ''): string {
  return typeof v === 'string' ? v : fallback;
}

function num(v: unknown, fallback: number, min = -Infinity, max = Infinity): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === 'boolean' ? v : fallback;
}

function color(v: unknown, fallback: string): string {
  const s = str(v);
  return /^#[0-9a-fA-F]{3,8}$/.test(s) ? s : fallback;
}

export class ValidationError extends Error {}

/** URL schemes we are willing to hand to the operating system. */
export const SAFE_URL_SCHEMES = [
  'http:',
  'https:',
  'mailto:',
  'obs:',
  'steam:',
  'discord:',
  'spotify:',
  'ms-settings:'
];

export function isSafeUrl(input: string): boolean {
  try {
    const url = new URL(input.trim());
    return SAFE_URL_SCHEMES.includes(url.protocol.toLowerCase());
  } catch {
    return false;
  }
}

export function sanitizeAction(raw: unknown): DeckAction | null {
  if (!isObj(raw)) return null;
  const type = str(raw.type) as ActionType;
  if (!ACTION_TYPES.includes(type)) return null;

  const defaults = structuredCloneSafe(ACTION_DEFAULT_CONFIG[type]) as Record<string, unknown>;
  const incoming = isObj(raw.config) ? raw.config : {};
  const config: Record<string, unknown> = { ...defaults };

  for (const key of Object.keys(defaults)) {
    if (!(key in incoming)) continue;
    const def = defaults[key];
    const val = incoming[key];
    if (typeof def === 'number') config[key] = num(val, def as number);
    else if (typeof def === 'boolean') config[key] = bool(val, def as boolean);
    else if (typeof def === 'string') config[key] = str(val, def as string);
    else config[key] = val ?? def;
  }

  if (type === 'delay') config.ms = num(config.ms, 500, 0, MAX_DELAY_MS);
  // pageId defaults to undefined, which the JSON-based clone of the defaults drops, so keep it explicitly.
  if (type === 'navigate') {
    if (typeof incoming.pageId === 'string' && incoming.pageId) config.pageId = incoming.pageId.slice(0, 100);
    else delete config.pageId;
  }
  if (type === 'sound') config.volume = num(config.volume, 0.8, 0, 1);
  if (type === 'hotkey') config.repeat = num(config.repeat, 1, 1, 50);
  if (type === 'media') {
    if (!MEDIA_COMMANDS.includes(config.command as MediaCommand)) config.command = 'playPause';
    config.steps = Math.round(num(config.steps, 3, 1, 25));
  }
  if (type === 'url') config.browser = browserValue(config.browser, true);
  if (type === 'system' && !SYSTEM_COMMANDS.includes(config.command as SystemCommand)) config.command = 'screenshot';
  if (type === 'counter') {
    config.name = counterName(config.name);
    if (!COUNTER_OPS.includes(config.op as CounterOp)) config.op = 'add';
    config.amount = Math.round(num(config.amount, 1, config.op === 'set' ? -1_000_000 : 1, 1_000_000));
    config.filePath = textFilePath(config.filePath);
    config.format = str(config.format, '{name}: {count}').slice(0, 120) || '{count}';
  }

  return {
    id: str(raw.id) || uid('act'),
    type,
    label: str(raw.label) || undefined,
    enabled: bool(raw.enabled, true),
    delayBeforeMs: num(raw.delayBeforeMs, 0, 0, MAX_DELAY_MS),
    delayAfterMs: num(raw.delayAfterMs, 0, 0, MAX_DELAY_MS),
    continueOnError: bool(raw.continueOnError, false),
    config: config as DeckAction['config']
  };
}

export function sanitizeButton(raw: unknown): DeckButton | null {
  if (!isObj(raw)) return null;
  const base = createButton();
  const actionsRaw = Array.isArray(raw.actions) ? raw.actions : [];
  const actions = actionsRaw
    .map(sanitizeAction)
    .filter((a): a is DeckAction => a !== null)
    .slice(0, 200);

  return {
    ...base,
    id: str(raw.id) || base.id,
    name: str(raw.name, 'Button').slice(0, 60),
    description: str(raw.description).slice(0, 400),
    emoji: str(raw.emoji, '').slice(0, 8),
    imagePath: typeof raw.imagePath === 'string' ? raw.imagePath : null,
    bgColor: color(raw.bgColor, base.bgColor),
    textColor: color(raw.textColor, base.textColor),
    enabled: bool(raw.enabled, true),
    requireConfirm: bool(raw.requireConfirm, false),
    preventDoubleRun: bool(raw.preventDoubleRun, true),
    stopOnError: bool(raw.stopOnError, true),
    showCounter: bool(raw.showCounter, false),
    showLastUsed: bool(raw.showLastUsed, false),
    globalHotkey: str(raw.globalHotkey).slice(0, 60),
    useCount: num(raw.useCount, 0, 0),
    lastUsed: typeof raw.lastUsed === 'number' ? raw.lastUsed : null,
    actions,
    holdActions: (Array.isArray(raw.holdActions) ? raw.holdActions : [])
      .map(sanitizeAction)
      .filter((a): a is DeckAction => a !== null)
      .slice(0, 200),
    holdMs: Math.round(num(raw.holdMs, 500, 200, 5000))
  };
}

export function sanitizePage(raw: unknown): DeckPage {
  if (!isObj(raw)) return createPage();
  const rows = Math.round(num(raw.rows, 3, 1, MAX_GRID));
  const cols = Math.round(num(raw.cols, 5, 1, MAX_GRID));
  const size = rows * cols;
  const slotsRaw = Array.isArray(raw.slots) ? raw.slots : [];
  const slots: (DeckButton | null)[] = new Array(size).fill(null);
  for (let i = 0; i < size; i++) slots[i] = slotsRaw[i] ? sanitizeButton(slotsRaw[i]) : null;
  return {
    id: str(raw.id) || uid('page'),
    name: str(raw.name, 'Page').slice(0, 40),
    rows,
    cols,
    slots
  };
}

export function sanitizeProfile(raw: unknown): Profile {
  if (!isObj(raw)) throw new ValidationError('Profile data is not an object.');
  const name = str(raw.name, '').trim();
  if (!name) throw new ValidationError('Profile is missing a name.');
  const pagesRaw = Array.isArray(raw.pages) ? raw.pages : [];
  const pages = pagesRaw.slice(0, 50).map(sanitizePage);
  if (pages.length === 0) pages.push(createPage('Main'));
  return { id: str(raw.id) || uid('prof'), name: name.slice(0, 60), pages };
}

export function sanitizeSound(raw: unknown): SoundEntry | null {
  if (!isObj(raw)) return null;
  const path = str(raw.path);
  if (!path) return null;
  return {
    id: str(raw.id) || uid('snd'),
    name: str(raw.name, path.split(/[\\/]/).pop() || 'Sound').slice(0, 80),
    path,
    volume: num(raw.volume, 0.8, 0, 1),
    addedAt: num(raw.addedAt, Date.now()),
    tags: Array.isArray(raw.tags) ? raw.tags.filter((t) => typeof t === 'string').slice(0, 20) : []
  };
}

export function sanitizeSettings(raw: unknown): AppSettings {
  const base = defaultSettings();
  if (!isObj(raw)) return base;
  const g = isObj(raw.general) ? raw.general : {};
  const o = isObj(raw.obs) ? raw.obs : {};
  const a = isObj(raw.audio) ? raw.audio : {};
  const u = isObj(raw.ui) ? raw.ui : {};
  const h = isObj(raw.hardware) ? raw.hardware : {};
  return {
    general: {
      startWithOS: bool(g.startWithOS, base.general.startWithOS),
      startMinimized: bool(g.startMinimized, base.general.startMinimized),
      minimizeToTray: bool(g.minimizeToTray, base.general.minimizeToTray),
      closeToTray: bool(g.closeToTray, base.general.closeToTray),
      confirmDeleteButton: bool(g.confirmDeleteButton, base.general.confirmDeleteButton),
      confirmDangerousActions: bool(
        g.confirmDangerousActions,
        base.general.confirmDangerousActions
      ),
      accent: color(g.accent, base.general.accent),
      browser: browserValue(g.browser, false),
      testVersions: bool(g.testVersions, base.general.testVersions)
    },
    obs: {
      host: str(o.host, base.obs.host).slice(0, 200),
      port: Math.round(num(o.port, base.obs.port, 1, 65535)),
      password: str(o.password, ''),
      autoConnect: bool(o.autoConnect, base.obs.autoConnect),
      autoReconnect: bool(o.autoReconnect, base.obs.autoReconnect)
    },
    audio: {
      outputDeviceId: str(a.outputDeviceId, base.audio.outputDeviceId),
      defaultVolume: num(a.defaultVolume, base.audio.defaultVolume, 0, 1),
      maxSimultaneous: Math.round(num(a.maxSimultaneous, base.audio.maxSimultaneous, 1, 32)),
      stopPreviousOnPlay: bool(a.stopPreviousOnPlay, base.audio.stopPreviousOnPlay)
    },
    ui: {
      locked: bool(u.locked, base.ui.locked),
      lastPageId: typeof u.lastPageId === 'string' ? u.lastPageId : null,
      buttonSize: Math.round(num(u.buttonSize, base.ui.buttonSize, 72, 220)),
      showWelcome: bool(u.showWelcome, base.ui.showWelcome),
      setupDismissed: bool(u.setupDismissed, base.ui.setupDismissed),
      lastSeenVersion: typeof u.lastSeenVersion === 'string' ? u.lastSeenVersion.slice(0, 32) : ''
    },
    hardware: {
      enabled: bool(h.enabled, base.hardware.enabled),
      autoConnect: bool(h.autoConnect, base.hardware.autoConnect),
      rows: Math.round(num(h.rows, base.hardware.rows, 1, 8)),
      cols: Math.round(num(h.cols, base.hardware.cols, 1, 8)),
      mirrorPresses: bool(h.mirrorPresses, base.hardware.mirrorPresses),
      rotation: [0, 90, 180, 270].includes(Number(h.rotation)) ? Number(h.rotation) : base.hardware.rotation,
      brightness: Math.round(num(h.brightness, base.hardware.brightness, 1, 31)),
      idleDimMinutes: Math.round(num(h.idleDimMinutes, base.hardware.idleDimMinutes, 0, 120)),
      syncLeds: bool(h.syncLeds, base.hardware.syncLeds)
    }
  };
}

/** Repairs whatever we can and never throws - used when loading the local data file. */
export function sanitizeAppData(raw: unknown): AppData {
  if (!isObj(raw)) return defaultData();
  let profiles: Profile[] = [];
  if (Array.isArray(raw.profiles)) {
    for (const p of raw.profiles) {
      try {
        profiles.push(sanitizeProfile(p));
      } catch {
        /* skip unreadable profile rather than losing the whole file */
      }
    }
  }
  if (profiles.length === 0) profiles = [createProfile('Default')];

  const sounds = Array.isArray(raw.sounds)
    ? raw.sounds.map(sanitizeSound).filter((s): s is SoundEntry => s !== null)
    : [];

  const activeProfileId = str(raw.activeProfileId);
  return {
    version: DATA_VERSION,
    activeProfileId: profiles.some((p) => p.id === activeProfileId)
      ? activeProfileId
      : profiles[0].id,
    profiles,
    sounds,
    settings: sanitizeSettings(raw.settings),
    activity: sanitizeActivity(raw.activity),
    counters: sanitizeCounters(raw.counters)
  };
}

const SOURCES: PressSource[] = ['pad', 'screen', 'hotkey', 'search'];
export const MAX_ACTIVITY = 300;

export function sanitizeActivity(raw: unknown): ActivityEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: ActivityEntry[] = [];
  for (const e of raw.slice(0, MAX_ACTIVITY)) {
    if (!isObj(e) || typeof e.ts !== 'number' || typeof e.buttonId !== 'string') continue;
    out.push({
      ts: e.ts,
      buttonId: e.buttonId,
      name: str(e.name, 'Button').slice(0, 60),
      emoji: str(e.emoji, '').slice(0, 8),
      source: SOURCES.includes(e.source as PressSource) ? (e.source as PressSource) : 'screen',
      hold: bool(e.hold, false)
    });
  }
  return out;
}

export interface ProfileExport {
  format: 'tropdeck-profile';
  version: number;
  exportedAt: number;
  profile: Profile;
}

export function buildProfileExport(profile: Profile): ProfileExport {
  return {
    format: 'tropdeck-profile',
    version: DATA_VERSION,
    exportedAt: Date.now(),
    profile: structuredCloneSafe(profile)
  };
}

/** Strict: throws ValidationError so the UI can show a precise message. */
export function parseProfileImport(text: string): Profile {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ValidationError('The file is not valid JSON.');
  }
  if (!isObj(parsed)) throw new ValidationError('The file does not contain profile data.');
  if (parsed.format !== 'tropdeck-profile') {
    throw new ValidationError('The file is not a TropDeck profile export.');
  }
  if (num(parsed.version, 0) > DATA_VERSION) {
    throw new ValidationError('The profile was made with a newer version of TropDeck.');
  }
  const profile = sanitizeProfile(parsed.profile);
  profile.id = uid('prof'); // never collide with an existing profile
  return profile;
}

/** Lists action types an imported profile will be allowed to run, for the review dialog. */
export function summarizeProfileRisk(profile: Profile): { type: ActionType; count: number }[] {
  const counts = new Map<ActionType, number>();
  for (const page of profile.pages) {
    for (const slot of page.slots) {
      if (!slot) continue;
      for (const action of [...slot.actions, ...(slot.holdActions ?? [])]) {
        counts.set(action.type, (counts.get(action.type) ?? 0) + 1);
      }
    }
  }
  return [...counts.entries()].map(([type, count]) => ({ type, count }));
}
