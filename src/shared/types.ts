/**
 * TropDeck shared type definitions.
 * Used by both the Electron main process and the React renderer.
 */

export const DATA_VERSION = 1;

export type ActionType =
  | 'sound'
  | 'obs'
  | 'hotkey'
  | 'launch'
  | 'url'
  | 'clipboard'
  | 'delay'
  | 'navigate'
  | 'media'
  | 'system'
  | 'counter';

export type SystemCommand = 'screenshot' | 'showDesktop' | 'lockPc' | 'taskManager' | 'calculator' | 'explorer' | 'settings';

export type CounterOp = 'add' | 'subtract' | 'reset' | 'set';

export type MediaCommand = 'playPause' | 'next' | 'previous' | 'stop' | 'volumeUp' | 'volumeDown' | 'mute';

export type ObsCommand =
  | 'setScene'
  | 'startStream'
  | 'stopStream'
  | 'toggleStream'
  | 'startRecord'
  | 'stopRecord'
  | 'toggleRecord'
  | 'pauseRecord'
  | 'resumeRecord'
  | 'setSourceVisible'
  | 'toggleSourceVisible'
  | 'setInputMute'
  | 'toggleInputMute'
  | 'setInputVolume'
  | 'restartMedia'
  | 'playPauseMedia'
  | 'stopMedia'
  | 'setStudioMode'
  | 'triggerTransition'
  | 'saveReplay'
  | 'toggleReplayBuffer'
  | 'toggleVirtualCam';

export type ClipboardMode = 'copy' | 'type' | 'paste' | 'clear';

export type NavigateTarget = 'page' | 'next' | 'prev' | 'home' | 'back';

export interface ActionConfigMap {
  sound: {
    soundId: string | null;
    /** Fallback if the sound is not in the library (absolute path). */
    filePath?: string;
    volume: number; // 0..1
    loop: boolean;
    stopAfterMs: number; // 0 = disabled
    stopOthers: boolean;
    waitForEnd: boolean;
  };
  obs: {
    command: ObsCommand;
    sceneName?: string;
    sourceName?: string; // scene item name
    inputName?: string;
    visible?: boolean;
    muted?: boolean;
    volumeDb?: number; // -100..26
    transitionName?: string;
    enabled?: boolean;
  };
  hotkey: {
    /** Human readable accelerator, e.g. "Ctrl+Shift+M" */
    combo: string;
    repeat: number;
    blurFirst: boolean;
  };
  launch: {
    target: string; // file, folder, executable, or shell:AppsFolder\<AppID> for a Start-menu / Store app
    args: string;
    kind: 'auto' | 'shell' | 'process';
    /** Display name of a Start-menu app picked from the list ('' for files and programs). */
    appName: string;
  };
  url: {
    url: string;
    /** '' = use the app setting, '::default' = the Windows default browser, otherwise an installed browser's .exe. */
    browser: string;
  };
  clipboard: {
    mode: ClipboardMode;
    text: string;
    blurFirst: boolean;
  };
  delay: {
    ms: number;
  };
  navigate: {
    target: NavigateTarget;
    pageId?: string;
  };
  media: {
    command: MediaCommand;
    /** Volume up/down only: how many 2% steps per press. */
    steps: number;
  };
  system: {
    command: SystemCommand;
  };
  counter: {
    /** Counters with the same name share one value, e.g. a +1 and a -1 button. */
    name: string;
    op: CounterOp;
    amount: number;
    /** Optional .txt file that gets the text below on every change (show it in OBS with a Text source). */
    filePath: string;
    /** {name} and {count} are filled in. */
    format: string;
  };
}

export interface DeckAction<T extends ActionType = ActionType> {
  id: string;
  type: T;
  label?: string;
  enabled: boolean;
  delayBeforeMs: number;
  delayAfterMs: number;
  continueOnError: boolean;
  config: ActionConfigMap[T];
}

export interface DeckButton {
  id: string;
  name: string;
  description: string;
  emoji: string;
  /** Absolute path to a user image, rendered through the tropdeck:// protocol. */
  imagePath: string | null;
  bgColor: string;
  textColor: string;
  enabled: boolean;
  requireConfirm: boolean;
  preventDoubleRun: boolean;
  stopOnError: boolean;
  showCounter: boolean;
  showLastUsed: boolean;
  /** Global hotkey accelerator, e.g. "F13" or "Control+Alt+1". Empty = none. */
  globalHotkey: string;
  useCount: number;
  lastUsed: number | null;
  actions: DeckAction[];
  /** Runs instead of `actions` when the key is held down past holdMs. Empty = no hold action. */
  holdActions: DeckAction[];
  /** How long a press counts as a hold, in milliseconds. */
  holdMs: number;
}

export interface DeckPage {
  id: string;
  name: string;
  rows: number;
  cols: number;
  /** Length is rows*cols. null means an empty slot. */
  slots: (DeckButton | null)[];
}

export interface Profile {
  id: string;
  name: string;
  pages: DeckPage[];
}

export interface SoundEntry {
  id: string;
  name: string;
  path: string;
  volume: number;
  addedAt: number;
  tags: string[];
}

export interface ObsSettings {
  host: string;
  port: number;
  password: string;
  autoConnect: boolean;
  autoReconnect: boolean;
}

export interface AppSettings {
  general: {
    startWithOS: boolean;
    startMinimized: boolean;
    minimizeToTray: boolean;
    closeToTray: boolean;
    confirmDeleteButton: boolean;
    confirmDangerousActions: boolean;
    accent: string;
    /** Browser for "Open URL" buttons: '' = the Windows default, otherwise an installed browser's .exe. */
    browser: string;
    /** Also get test versions (pre-releases) through the update button. */
    testVersions: boolean;
  };
  obs: ObsSettings;
  audio: {
    outputDeviceId: string;
    defaultVolume: number;
    maxSimultaneous: number;
    stopPreviousOnPlay: boolean;
  };
  ui: {
    locked: boolean;
    lastPageId: string | null;
    buttonSize: number;
    showWelcome: boolean;
    setupDismissed: boolean;
    /** Version whose "What's new" note was last shown. */
    lastSeenVersion: string;
  };
  hardware: HardwareSettings;
}

/** The physical DIY pad (Raspberry Pi Pico running the TropDeck firmware). */
export interface HardwareSettings {
  enabled: boolean;
  autoConnect: boolean;
  /** Physical layout of the pad; key n maps to row n / cols, column n % cols. */
  rows: number;
  cols: number;
  /** Light the matching on-screen button while a pad key is held. */
  mirrorPresses: boolean;
  /** Turn the pad 0/90/180/270 degrees if you mount it sideways. */
  rotation: number;
  /** LED brightness, 1-31. */
  brightness: number;
  /** Dim the keys after this many minutes without a press (0 = never). Never dims while live or recording. */
  idleDimMinutes: number;
  /** Colour the pad's keys to match the buttons on screen. */
  syncLeds: boolean;
}

export type PressSource = 'pad' | 'screen' | 'hotkey' | 'search';

export interface ActivityEntry {
  ts: number;
  buttonId: string;
  name: string;
  emoji: string;
  source: PressSource;
  hold: boolean;
}

export interface AppData {
  version: number;
  activeProfileId: string;
  profiles: Profile[];
  sounds: SoundEntry[];
  settings: AppSettings;
  /** Newest first, capped. Powers "Recent activity" and the weekly stats. */
  activity: ActivityEntry[];
  /** Current value of each named counter. */
  counters: Record<string, number>;
}

export type ObsStatus = 'disconnected' | 'connecting' | 'connected' | 'error';

export interface ObsState {
  status: ObsStatus;
  message: string;
  scenes: string[];
  currentScene: string | null;
  inputs: { name: string; kind: string }[];
  sceneItems: Record<string, string[]>;
  streaming: boolean;
  recording: boolean;
  recordPaused: boolean;
  transitions: string[];
  /** Inputs that are currently muted, so mute buttons can show their state. */
  mutedInputs: string[];
}

export type PadStatus = 'off' | 'searching' | 'connected' | 'unsupported' | 'error';

export interface PadState {
  status: PadStatus;
  message: string;
  /** Key count the firmware reported, 0 until it says hello. */
  keys: number;
  /** Raw pad keys currently held down. */
  held: number[];
  lastKey: number | null;
}

export interface LogEntry {
  ts: number;
  level: 'info' | 'warn' | 'error';
  scope: string;
  message: string;
}

export interface HotkeyReport {
  buttonId: string;
  accelerator: string;
  ok: boolean;
  reason?: string;
}

export interface Result<T = void> {
  ok: boolean;
  data?: T;
  error?: string;
}
