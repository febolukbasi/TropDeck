import {
  ActionConfigMap,
  ActionType,
  AppData,
  AppSettings,
  DATA_VERSION,
  DeckAction,
  DeckButton,
  DeckPage,
  Profile
} from './types';

export function uid(prefix = 'id'): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export const ACTION_DEFAULT_CONFIG: { [K in ActionType]: ActionConfigMap[K] } = {
  sound: {
    soundId: null,
    volume: 0.8,
    loop: false,
    stopAfterMs: 0,
    stopOthers: false,
    waitForEnd: false
  },
  obs: {
    command: 'setScene',
    sceneName: '',
    sourceName: '',
    inputName: '',
    visible: true,
    muted: true,
    volumeDb: 0
  },
  hotkey: { combo: 'Ctrl+Shift+M', repeat: 1, blurFirst: true },
  launch: { target: '', args: '', kind: 'auto', appName: '' },
  url: { url: 'https://', browser: '' },
  clipboard: { mode: 'copy', text: '', blurFirst: true },
  delay: { ms: 500 },
  navigate: { target: 'page', pageId: undefined },
  media: { command: 'playPause', steps: 3 },
  system: { command: 'screenshot' },
  counter: { name: 'Deaths', op: 'add', amount: 1, filePath: '', format: '{name}: {count}' }
};

export const ACTION_LABELS: Record<ActionType, string> = {
  sound: 'Play sound',
  obs: 'OBS',
  hotkey: 'Keyboard shortcut',
  launch: 'Launch app or file',
  url: 'Open URL',
  clipboard: 'Text & clipboard',
  delay: 'Wait',
  navigate: 'Go to page',
  media: 'Media & volume',
  system: 'PC & Windows',
  counter: 'Counter'
};

export const ACTION_ICONS: Record<ActionType, string> = {
  sound: '🔊',
  obs: '🎬',
  hotkey: '⌨️',
  launch: '🚀',
  url: '🌐',
  clipboard: '📋',
  delay: '⏱️',
  navigate: '🧭',
  media: '⏯️',
  system: '🖥️',
  counter: '🔢'
};

export function createAction<T extends ActionType>(type: T): DeckAction<T> {
  return {
    id: uid('act'),
    type,
    enabled: true,
    delayBeforeMs: 0,
    delayAfterMs: 0,
    continueOnError: false,
    config: structuredCloneSafe(ACTION_DEFAULT_CONFIG[type])
  };
}

export function createButton(partial: Partial<DeckButton> = {}): DeckButton {
  return {
    id: uid('btn'),
    name: 'New button',
    description: '',
    emoji: '⭐',
    imagePath: null,
    bgColor: '#5bb5a2',
    textColor: '#d9e2de',
    enabled: true,
    requireConfirm: false,
    preventDoubleRun: true,
    stopOnError: true,
    showCounter: false,
    showLastUsed: false,
    globalHotkey: '',
    useCount: 0,
    lastUsed: null,
    actions: [],
    holdActions: [],
    holdMs: 500,
    ...partial
  };
}

/** Pages default to 4x4 so they line up one-to-one with the Pico RGB Keypad. */
export function createPage(name = 'Page 1', rows = 4, cols = 4): DeckPage {
  return {
    id: uid('page'),
    name,
    rows,
    cols,
    slots: new Array(rows * cols).fill(null)
  };
}

export function createProfile(name = 'Default'): Profile {
  return { id: uid('prof'), name, pages: [createPage('Main')] };
}

export function defaultSettings(): AppSettings {
  return {
    general: {
      startWithOS: false,
      startMinimized: false,
      minimizeToTray: true,
      closeToTray: true,
      confirmDeleteButton: true,
      confirmDangerousActions: true,
      accent: '#86cf6e',
      browser: '',
      testVersions: false
    },
    obs: {
      host: '127.0.0.1',
      port: 4455,
      password: '',
      autoConnect: true,
      autoReconnect: true
    },
    audio: {
      outputDeviceId: 'default',
      defaultVolume: 0.8,
      maxSimultaneous: 8,
      stopPreviousOnPlay: false
    },
    ui: { locked: false, lastPageId: null, buttonSize: 112, showWelcome: true, setupDismissed: false, lastSeenVersion: '' },
    hardware: {
      enabled: true,
      autoConnect: true,
      rows: 4,
      cols: 4,
      mirrorPresses: true,
      rotation: 90, // cable pointing away from you: keys left, Pico right (as in the TropDeck case)
      brightness: 8,
      idleDimMinutes: 10,
      syncLeds: true
    }
  };
}

/** A small starter layout so the app (and the pad's lights) are never empty on first run. */
export function starterProfile(): Profile {
  const profile = createProfile('Streaming');
  const page = profile.pages[0];
  page.name = 'Main';

  const scene = (name: string, emoji: string, sceneName: string, bgColor: string) => {
    const b = createButton({ name, emoji, bgColor, description: `Switch OBS to the "${sceneName}" scene` });
    b.actions.push({ ...createAction('obs'), config: { ...ACTION_DEFAULT_CONFIG.obs, command: 'setScene', sceneName } });
    return b;
  };

  const live = scene('Live', '🎮', 'Live', '#86cf6e');
  const starting = scene('Starting soon', '⏳', 'Starting soon', '#5bb5a2');
  const brb = scene('BRB', '☕', 'BRB', '#e0c79a');
  // Tap for BRB, hold to go straight to the ending scene.
  brb.holdActions.push({
    ...createAction('obs'),
    config: { ...ACTION_DEFAULT_CONFIG.obs, command: 'setScene', sceneName: 'Ending' }
  });

  const mic = createButton({ name: 'Mic', emoji: '🎙️', bgColor: '#f08a9b', description: 'Mute or unmute your mic in OBS' });
  mic.actions.push({
    ...createAction('obs'),
    config: { ...ACTION_DEFAULT_CONFIG.obs, command: 'toggleInputMute', inputName: 'Mic/Aux' }
  });

  const rec = createButton({ name: 'Record', emoji: '⏺️', bgColor: '#f0a060' });
  rec.actions.push({ ...createAction('obs'), config: { ...ACTION_DEFAULT_CONFIG.obs, command: 'toggleRecord' } });

  const airhorn = createButton({ name: 'Airhorn', emoji: '📯', bgColor: '#e0d870' });
  airhorn.actions.push(createAction('sound'));

  const sounds = createButton({ name: 'Sounds', emoji: '🎵', bgColor: '#b89cf0', description: 'Open the sound effects page' });
  const sfxPage = createPage('Sound effects');
  profile.pages.push(sfxPage);
  sounds.actions.push({ ...createAction('navigate'), config: { target: 'page', pageId: sfxPage.id } });

  const back = createButton({ name: 'Back', emoji: '⬅️', bgColor: '#c9d3cf' });
  back.actions.push({ ...createAction('navigate'), config: { target: 'back' } });
  sfxPage.slots[sfxPage.slots.length - 1] = back;

  page.slots[0] = live;
  page.slots[1] = starting;
  page.slots[2] = brb;
  page.slots[3] = mic;
  page.slots[4] = rec;
  page.slots[5] = airhorn;
  page.slots[15] = sounds;

  return profile;
}

export function defaultData(): AppData {
  const profile = starterProfile();
  return {
    version: DATA_VERSION,
    activeProfileId: profile.id,
    profiles: [profile],
    sounds: [],
    settings: defaultSettings(),
    activity: [],
    counters: {}
  };
}

export function structuredCloneSafe<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
