import { appIdOf } from '@shared/apps';
import { ActionConfigMap, ActionType, AppSettings, DeckAction, SoundEntry } from '@shared/types';
import { ACTION_LABELS } from '@shared/defaults';
import { audioEngine } from '../audio/AudioEngine';

export interface RunContext {
  sounds: SoundEntry[];
  settings: AppSettings;
  navigate: (target: string, pageId?: string) => void;
  signal: { cancelled: boolean };
  /** Named counters (Counter step). Optional so older callers and tests keep working. */
  getCounter?: (name: string) => number;
  setCounter?: (name: string, value: number) => void;
}

export interface ActionHandler<T extends ActionType = ActionType> {
  type: T;
  label: string;
  /** Short human sentence shown in the button editor list. */
  describe: (action: DeckAction<T>, ctx: { sounds: SoundEntry[] }) => string;
  run: (action: DeckAction<T>, ctx: RunContext) => Promise<void>;
}

function unwrap(result: { ok: boolean; error?: string }): void {
  if (!result.ok) throw new Error(result.error || 'The action failed.');
}

export const sleep = (ms: number, signal?: { cancelled: boolean }) =>
  new Promise<void>((resolve) => {
    const step = 50;
    let waited = 0;
    const tick = () => {
      if (signal?.cancelled || waited >= ms) return resolve();
      waited += step;
      window.setTimeout(tick, Math.min(step, ms - waited + step));
    };
    if (ms <= 0) resolve();
    else tick();
  });

/** Every step type the app can run. register() adds to it directly, so a step registered
 *  anywhere in this file (even at the end) is always known. */
export const actionRegistry = new Map<ActionType, ActionHandler>();

function register<T extends ActionType>(handler: ActionHandler<T>) {
  actionRegistry.set(handler.type, handler as unknown as ActionHandler);
}

register<'sound'>({
  type: 'sound',
  label: ACTION_LABELS.sound,
  describe: (action, { sounds }) => {
    const cfg = action.config as ActionConfigMap['sound'];
    const sound = sounds.find((s) => s.id === cfg.soundId);
    const name = sound?.name ?? (cfg.filePath ? cfg.filePath.split(/[\\/]/).pop() : null);
    return name ? `Play "${name}"` : 'Play sound (nothing selected yet)';
  },
  run: async (action, ctx) => {
    const cfg = action.config as ActionConfigMap['sound'];
    const sound = ctx.sounds.find((s) => s.id === cfg.soundId);
    const path = sound?.path ?? cfg.filePath ?? '';
    if (!path) throw new Error('Pick a sound for this action first.');
    await audioEngine.play(path, {
      volume: cfg.volume,
      loop: cfg.loop,
      stopAfterMs: cfg.stopAfterMs,
      stopOthers: cfg.stopOthers || ctx.settings.audio.stopPreviousOnPlay,
      waitForEnd: cfg.waitForEnd,
      label: sound?.name ?? path.split(/[\\/]/).pop() ?? 'Sound'
    });
  }
});

const OBS_COMMAND_TEXT: Record<string, string> = {
  setScene: 'Switch scene',
  startStream: 'Start streaming',
  stopStream: 'Stop streaming',
  toggleStream: 'Start or stop streaming',
  startRecord: 'Start recording',
  stopRecord: 'Stop recording',
  toggleRecord: 'Start or stop recording',
  pauseRecord: 'Pause recording',
  resumeRecord: 'Resume recording',
  setSourceVisible: 'Show or hide a source',
  toggleSourceVisible: 'Toggle a source',
  setInputMute: 'Mute or unmute',
  toggleInputMute: 'Toggle mute',
  setInputVolume: 'Set volume',
  restartMedia: 'Restart media',
  playPauseMedia: 'Play or pause media',
  stopMedia: 'Stop media',
  setStudioMode: 'Studio mode',
  triggerTransition: 'Transition'
};

register<'obs'>({
  type: 'obs',
  label: ACTION_LABELS.obs,
  describe: (action) => {
    const cfg = action.config as ActionConfigMap['obs'];
    const base = OBS_COMMAND_TEXT[cfg.command] ?? cfg.command;
    const target = cfg.sceneName || cfg.sourceName || cfg.inputName;
    return target ? `OBS: ${base} — ${target}` : `OBS: ${base}`;
  },
  run: async (action) => {
    const cfg = action.config as ActionConfigMap['obs'];
    unwrap(await window.tropdeck.obs.run(cfg));
  }
});

register<'hotkey'>({
  type: 'hotkey',
  label: ACTION_LABELS.hotkey,
  describe: (action) => {
    const cfg = action.config as ActionConfigMap['hotkey'];
    return `Press ${cfg.combo || 'no shortcut set'}${cfg.repeat > 1 ? ` ×${cfg.repeat}` : ''}`;
  },
  run: async (action) => {
    const cfg = action.config as ActionConfigMap['hotkey'];
    if (!cfg.combo.trim()) throw new Error('This shortcut action has no keys set.');
    unwrap(await window.tropdeck.system.sendCombo(cfg.combo, cfg.repeat, cfg.blurFirst));
  }
});

register<'launch'>({
  type: 'launch',
  label: ACTION_LABELS.launch,
  describe: (action) => {
    const cfg = action.config as ActionConfigMap['launch'];
    if (cfg.appName && appIdOf(cfg.target)) return `Open ${cfg.appName}`;
    const name = cfg.target ? cfg.target.split(/[\\/]/).pop() : null;
    return name ? `Open ${name}` : 'Open a program (nothing selected yet)';
  },
  run: async (action) => {
    const cfg = action.config as ActionConfigMap['launch'];
    unwrap(await window.tropdeck.system.launch(cfg.target, cfg.args, cfg.kind, cfg.appName ?? ''));
  }
});

register<'url'>({
  type: 'url',
  label: ACTION_LABELS.url,
  describe: (action) => {
    const cfg = action.config as ActionConfigMap['url'];
    return cfg.url && cfg.url !== 'https://' ? `Open ${cfg.url}` : 'Open a link (no address yet)';
  },
  run: async (action) => {
    const cfg = action.config as ActionConfigMap['url'];
    unwrap(await window.tropdeck.system.openUrl(cfg.url, cfg.browser ?? ''));
  }
});

const MEDIA_TEXT: Record<string, string> = {
  playPause: 'Play / pause',
  next: 'Next track',
  previous: 'Previous track',
  stop: 'Stop playback',
  volumeUp: 'Volume up',
  volumeDown: 'Volume down',
  mute: 'Mute / unmute sound'
};

register<'media'>({
  type: 'media',
  label: ACTION_LABELS.media,
  describe: (action) => {
    const cfg = action.config as ActionConfigMap['media'];
    const text = MEDIA_TEXT[cfg.command] ?? 'Media key';
    return cfg.command === 'volumeUp' || cfg.command === 'volumeDown' ? `${text} ${cfg.steps * 2}%` : text;
  },
  run: async (action) => {
    const cfg = action.config as ActionConfigMap['media'];
    unwrap(await window.tropdeck.system.media(cfg.command, cfg.steps));
  }
});

register<'clipboard'>({
  type: 'clipboard',
  label: ACTION_LABELS.clipboard,
  describe: (action) => {
    const cfg = action.config as ActionConfigMap['clipboard'];
    const preview = cfg.text.length > 26 ? `${cfg.text.slice(0, 26)}…` : cfg.text;
    const verbs: Record<string, string> = {
      copy: 'Copy to clipboard',
      paste: 'Paste text',
      type: 'Type text',
      clear: 'Clear the clipboard'
    };
    return cfg.mode === 'clear' ? verbs.clear : `${verbs[cfg.mode]}: "${preview}"`;
  },
  run: async (action) => {
    const cfg = action.config as ActionConfigMap['clipboard'];
    unwrap(await window.tropdeck.system.clipboard(cfg.mode, cfg.text, cfg.blurFirst));
  }
});

register<'delay'>({
  type: 'delay',
  label: ACTION_LABELS.delay,
  describe: (action) => {
    const cfg = action.config as ActionConfigMap['delay'];
    return cfg.ms >= 1000 ? `Wait ${(cfg.ms / 1000).toFixed(cfg.ms % 1000 ? 1 : 0)} s` : `Wait ${cfg.ms} ms`;
  },
  run: async (action, ctx) => {
    const cfg = action.config as ActionConfigMap['delay'];
    await sleep(cfg.ms, ctx.signal);
  }
});

register<'navigate'>({
  type: 'navigate',
  label: ACTION_LABELS.navigate,
  describe: (action) => {
    const cfg = action.config as ActionConfigMap['navigate'];
    const text: Record<string, string> = {
      page: 'Go to a page',
      next: 'Go to the next page',
      prev: 'Go to the previous page',
      home: 'Go to the first page',
      back: 'Go back'
    };
    return text[cfg.target] ?? 'Go to a page';
  },
  run: async (action, ctx) => {
    const cfg = action.config as ActionConfigMap['navigate'];
    ctx.navigate(cfg.target, cfg.pageId);
  }
});

export function describeAction(action: DeckAction, sounds: SoundEntry[]): string {
  const handler = actionRegistry.get(action.type);
  if (!handler) return `Unknown action "${action.type}"`;
  return handler.describe(action, { sounds });
}

const SYSTEM_TEXT: Record<string, string> = {
  screenshot: 'Take a screenshot (snip)',
  showDesktop: 'Show the desktop',
  lockPc: 'Lock the PC',
  taskManager: 'Open Task Manager',
  calculator: 'Open the calculator',
  explorer: 'Open File Explorer',
  settings: 'Open Windows settings'
};

register<'system'>({
  type: 'system',
  label: ACTION_LABELS.system,
  describe: (action) => SYSTEM_TEXT[(action.config as ActionConfigMap['system']).command] ?? 'PC action',
  run: async (action) => {
    const cfg = action.config as ActionConfigMap['system'];
    unwrap(await window.tropdeck.system.command(cfg.command));
  }
});

/** The new value of a counter after one press. */
export function nextCount(current: number, op: string, amount: number): number {
  switch (op) {
    case 'subtract':
      return current - amount;
    case 'reset':
      return 0;
    case 'set':
      return amount;
    default:
      return current + amount;
  }
}

export function counterText(format: string, name: string, count: number): string {
  return (format || '{count}').replace(/\{name\}/g, name).replace(/\{count\}/g, String(count));
}

register<'counter'>({
  type: 'counter',
  label: ACTION_LABELS.counter,
  describe: (action) => {
    const cfg = action.config as ActionConfigMap['counter'];
    const verb: Record<string, string> = {
      add: `${cfg.name} +${cfg.amount}`,
      subtract: `${cfg.name} −${cfg.amount}`,
      reset: `Reset ${cfg.name}`,
      set: `Set ${cfg.name} to ${cfg.amount}`
    };
    return verb[cfg.op] ?? cfg.name;
  },
  run: async (action, ctx) => {
    const cfg = action.config as ActionConfigMap['counter'];
    if (!ctx.getCounter || !ctx.setCounter) throw new Error('Counters are not available here.');
    const value = nextCount(ctx.getCounter(cfg.name), cfg.op, cfg.amount);
    ctx.setCounter(cfg.name, value);
    if (cfg.filePath) unwrap(await window.tropdeck.system.writeText(cfg.filePath, counterText(cfg.format, cfg.name, value)));
  }
});
