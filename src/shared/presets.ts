// Ready-made profiles ("presets"). Adding one creates a normal profile you can change or delete.
import { ACTION_DEFAULT_CONFIG, createAction, createButton, createProfile, starterProfile } from './defaults';
import type { ActionConfigMap, ActionType, DeckAction, DeckButton, Profile } from './types';

export interface Preset {
  id: string;
  name: string;
  emoji: string;
  description: string;
  build: () => Profile;
}

function step<T extends ActionType>(type: T, config: Partial<ActionConfigMap[T]>): DeckAction<T> {
  const a = createAction(type);
  return { ...a, config: { ...(ACTION_DEFAULT_CONFIG[type] as object), ...config } as ActionConfigMap[T] };
}

function btn(name: string, emoji: string, bgColor: string, steps: DeckAction[], extra: Partial<DeckButton> = {}): DeckButton {
  const b = createButton({ name, emoji, bgColor, ...extra });
  b.actions.push(...steps);
  return b;
}

function profileOf(name: string, buttons: (DeckButton | null)[], pageName = 'Main'): Profile {
  const profile = createProfile(name);
  const page = profile.pages[0];
  page.name = pageName;
  buttons.slice(0, page.slots.length).forEach((b, i) => {
    page.slots[i] = b;
  });
  return profile;
}

const C = {
  green: '#86cf6e',
  teal: '#5bb5a2',
  sand: '#e0c79a',
  pink: '#f08a9b',
  orange: '#f0a060',
  yellow: '#e0d870',
  lilac: '#b89cf0',
  sky: '#8cc4f0',
  grey: '#c9d3cf',
  red: '#e86a6a'
};

const media = (name: string, emoji: string, color: string, command: ActionConfigMap['media']['command'], steps = 3) =>
  btn(name, emoji, color, [step('media', { command, steps })]);
const pc = (name: string, emoji: string, color: string, command: ActionConfigMap['system']['command']) =>
  btn(name, emoji, color, [step('system', { command })]);
const keys = (name: string, emoji: string, color: string, combo: string, description?: string) =>
  btn(name, emoji, color, [step('hotkey', { combo, repeat: 1, blurFirst: true })], description ? { description } : {});
const link = (name: string, emoji: string, color: string, url: string) => btn(name, emoji, color, [step('url', { url, browser: '' })]);
const obs = (name: string, emoji: string, color: string, config: Partial<ActionConfigMap['obs']>, description?: string) =>
  btn(name, emoji, color, [step('obs', config)], description ? { description } : {});
const counter = (name: string, emoji: string, color: string, op: ActionConfigMap['counter']['op'], counterName = 'Deaths') =>
  btn(name, emoji, color, [step('counter', { name: counterName, op, amount: op === 'set' ? 0 : 1 })]);
const typeText = (name: string, emoji: string, color: string, text: string) =>
  btn(name, emoji, color, [step('clipboard', { mode: 'paste', text, blurFirst: true })], { description: `Pastes: ${text}` });

export const PRESETS: Preset[] = [
  {
    id: 'streaming',
    name: 'Streaming starter',
    emoji: '🎮',
    description: 'OBS scenes (Live, Starting soon, BRB), mic mute, record, an airhorn and a sound-effects page.',
    build: starterProfile
  },
  {
    id: 'music',
    name: 'Music & media',
    emoji: '🎧',
    description: 'Play/pause, skip, volume and mute for Spotify, YouTube and other players, plus shortcuts to open them.',
    build: () =>
      profileOf(
        'Music & media',
        [
          media('Previous', '⏮️', C.lilac, 'previous'),
          media('Play / pause', '⏯️', C.green, 'playPause'),
          media('Next', '⏭️', C.lilac, 'next'),
          media('Stop', '⏹️', C.grey, 'stop'),
          media('Volume −', '🔉', C.sky, 'volumeDown', 3),
          media('Volume +', '🔊', C.sky, 'volumeUp', 3),
          media('Mute', '🔇', C.pink, 'mute'),
          null,
          link('Spotify', '🟢', C.green, 'spotify:'),
          link('YouTube Music', '🎵', C.red, 'https://music.youtube.com'),
          link('SoundCloud', '☁️', C.orange, 'https://soundcloud.com')
        ],
        'Media'
      )
  },
  {
    id: 'everyday',
    name: 'Everyday PC',
    emoji: '🖥️',
    description: 'Screenshot, show desktop, lock, copy/paste/undo, Task Manager, calculator, Explorer and volume.',
    build: () =>
      profileOf('Everyday PC', [
        pc('Screenshot', '📸', C.teal, 'screenshot'),
        pc('Desktop', '🪟', C.sky, 'showDesktop'),
        pc('Lock PC', '🔒', C.pink, 'lockPc'),
        pc('Explorer', '📁', C.sand, 'explorer'),
        keys('Copy', '📄', C.grey, 'Ctrl+C'),
        keys('Paste', '📋', C.grey, 'Ctrl+V'),
        keys('Undo', '↩️', C.grey, 'Ctrl+Z'),
        keys('Redo', '↪️', C.grey, 'Ctrl+Y'),
        pc('Task Manager', '📊', C.orange, 'taskManager'),
        pc('Calculator', '🧮', C.yellow, 'calculator'),
        pc('Settings', '⚙️', C.lilac, 'settings'),
        link('Google', '🔎', C.green, 'https://www.google.com'),
        media('Volume −', '🔉', C.sky, 'volumeDown', 3),
        media('Volume +', '🔊', C.sky, 'volumeUp', 3),
        media('Mute', '🔇', C.pink, 'mute'),
        media('Play / pause', '⏯️', C.green, 'playPause')
      ])
  },
  {
    id: 'gaming',
    name: 'Gaming & Discord',
    emoji: '🕹️',
    description: 'Discord mute/deafen, "clip that" from OBS, screenshots, launchers, music and quick chat lines.',
    build: () =>
      profileOf('Gaming & Discord', [
        keys('Discord mute', '🎙️', C.lilac, 'Ctrl+Shift+M', "Discord's default mute shortcut (Ctrl+Shift+M)"),
        keys('Discord deafen', '🎧', C.lilac, 'Ctrl+Shift+D', "Discord's default deafen shortcut (Ctrl+Shift+D)"),
        obs('Clip that!', '🎬', C.orange, { command: 'saveReplay' }, 'Saves the last moments with the OBS replay buffer'),
        pc('Screenshot', '📸', C.teal, 'screenshot'),
        link('Discord', '💬', C.lilac, 'discord://'),
        link('Steam', '🎮', C.sky, 'steam://open/main'),
        media('Play / pause', '⏯️', C.green, 'playPause'),
        media('Next song', '⏭️', C.green, 'next'),
        typeText('GG', '🤝', C.yellow, 'GG WP!'),
        typeText('BRB', '☕', C.sand, 'brb, 2 min'),
        media('Volume −', '🔉', C.sky, 'volumeDown', 3),
        media('Volume +', '🔊', C.sky, 'volumeUp', 3)
      ])
  },
  {
    id: 'streamer-tools',
    name: 'Streamer tools',
    emoji: '🛠️',
    description: 'A death counter (+1, −1, reset), clip that, replay buffer, virtual camera, scenes and ready-made chat lines.',
    build: () =>
      profileOf('Streamer tools', [
        counter('Death +1', '💀', C.red, 'add'),
        counter('Death −1', '↩️', C.grey, 'subtract'),
        counter('Reset deaths', '🔁', C.grey, 'reset'),
        obs('Clip that!', '🎬', C.orange, { command: 'saveReplay' }, 'Saves the last moments with the OBS replay buffer'),
        obs('Replay buffer', '⏺️', C.sand, { command: 'toggleReplayBuffer' }),
        obs('Virtual cam', '📷', C.sky, { command: 'toggleVirtualCam' }),
        obs('Mic', '🎙️', C.pink, { command: 'toggleInputMute', inputName: 'Mic/Aux' }),
        obs('Stream', '🔴', C.red, { command: 'toggleStream' }),
        obs('Starting soon', '⏳', C.teal, { command: 'setScene', sceneName: 'Starting soon' }),
        obs('Live', '🎮', C.green, { command: 'setScene', sceneName: 'Live' }),
        obs('BRB', '☕', C.sand, { command: 'setScene', sceneName: 'BRB' }),
        obs('Ending', '👋', C.lilac, { command: 'setScene', sceneName: 'Ending' }),
        typeText('Socials', '📣', C.yellow, 'Follow me everywhere: @yourname'),
        typeText('Discord link', '💬', C.lilac, 'Join the Discord: https://discord.gg/yourinvite'),
        typeText('Thanks!', '💚', C.green, 'Thank you so much for the support! 💚')
      ])
  }
];

/** Builds a fresh copy of a preset (new ids every time, so adding it twice gives two profiles). */
export function buildPreset(id: string): Profile | null {
  return PRESETS.find((p) => p.id === id)?.build() ?? null;
}

