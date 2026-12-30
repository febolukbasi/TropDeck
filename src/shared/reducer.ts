import { createButton, createPage, createProfile, structuredCloneSafe, uid } from './defaults';
import { AppData, AppSettings, DeckButton, DeckPage, PressSource, Profile, SoundEntry } from './types';
import { MAX_ACTIVITY } from './validate';

export type DataAction =
  | { kind: 'replaceAll'; data: AppData }
  | { kind: 'addProfile'; name: string }
  | { kind: 'setCounter'; name: string; value: number }
  | { kind: 'importProfile'; profile: Profile }
  | { kind: 'renameProfile'; profileId: string; name: string }
  | { kind: 'duplicateProfile'; profileId: string }
  | { kind: 'deleteProfile'; profileId: string }
  | { kind: 'selectProfile'; profileId: string }
  | { kind: 'addPage'; profileId: string; name: string }
  | { kind: 'renamePage'; pageId: string; name: string }
  | { kind: 'resizePage'; pageId: string; rows: number; cols: number }
  | { kind: 'deletePage'; pageId: string }
  | { kind: 'placeButton'; pageId: string; index: number; button: DeckButton }
  | { kind: 'updateButton'; button: DeckButton }
  | { kind: 'deleteButton'; buttonId: string }
  | { kind: 'duplicateButton'; buttonId: string }
  | { kind: 'moveButton'; fromPageId: string; fromIndex: number; toPageId: string; toIndex: number }
  | { kind: 'recordUse'; buttonId: string; source?: PressSource; hold?: boolean }
  | { kind: 'clearActivity' }
  | { kind: 'addSounds'; sounds: SoundEntry[] }
  | { kind: 'updateSound'; sound: SoundEntry }
  | { kind: 'deleteSound'; soundId: string }
  | { kind: 'setSettings'; settings: AppSettings };

const clone = structuredCloneSafe;

function findPage(data: AppData, pageId: string): { profile: Profile; page: DeckPage } | null {
  for (const profile of data.profiles) {
    const page = profile.pages.find((p) => p.id === pageId);
    if (page) return { profile, page };
  }
  return null;
}

function findButton(
  data: AppData,
  buttonId: string
): { page: DeckPage; index: number; button: DeckButton } | null {
  for (const profile of data.profiles) {
    for (const page of profile.pages) {
      const index = page.slots.findIndex((s) => s?.id === buttonId);
      if (index >= 0) return { page, index, button: page.slots[index]! };
    }
  }
  return null;
}

function firstFreeSlot(page: DeckPage): number {
  const index = page.slots.findIndex((s) => s === null);
  return index;
}

export function reducer(state: AppData, action: DataAction): AppData {
  switch (action.kind) {
    case 'replaceAll':
      return clone(action.data);

    case 'addProfile': {
      const next = clone(state);
      const profile = createProfile(action.name.trim() || 'New profile');
      next.profiles.push(profile);
      next.activeProfileId = profile.id;
      return next;
    }

    case 'importProfile': {
      const next = clone(state);
      const profile = clone(action.profile);
      const taken = new Set(next.profiles.map((p) => p.name.toLowerCase()));
      let name = profile.name;
      let n = 2;
      while (taken.has(name.toLowerCase())) name = `${profile.name} (${n++})`;
      profile.name = name;
      next.profiles.push(profile);
      return next;
    }

    case 'renameProfile': {
      const next = clone(state);
      const profile = next.profiles.find((p) => p.id === action.profileId);
      if (profile) profile.name = action.name.trim().slice(0, 60) || profile.name;
      return next;
    }

    case 'duplicateProfile': {
      const next = clone(state);
      const source = next.profiles.find((p) => p.id === action.profileId);
      if (!source) return state;
      const copy = clone(source);
      copy.id = uid('prof');
      copy.name = `${source.name} copy`;
      for (const page of copy.pages) {
        page.id = uid('page');
        for (const slot of page.slots) if (slot) slot.id = uid('btn');
      }
      // Page links inside the copy would still point at the original pages, so drop them.
      for (const page of copy.pages) {
        for (const slot of page.slots) {
          if (!slot) continue;
          for (const act of slot.actions) {
            if (act.type === 'navigate') (act.config as { pageId?: string }).pageId = undefined;
          }
        }
      }
      next.profiles.push(copy);
      return next;
    }

    case 'deleteProfile': {
      if (state.profiles.length <= 1) return state;
      const next = clone(state);
      next.profiles = next.profiles.filter((p) => p.id !== action.profileId);
      if (next.activeProfileId === action.profileId) next.activeProfileId = next.profiles[0].id;
      return next;
    }

    case 'selectProfile': {
      if (!state.profiles.some((p) => p.id === action.profileId)) return state;
      return { ...clone(state), activeProfileId: action.profileId };
    }

    case 'addPage': {
      const next = clone(state);
      const profile = next.profiles.find((p) => p.id === action.profileId);
      if (!profile) return state;
      const template = profile.pages[0];
      profile.pages.push(
        createPage(action.name.trim() || `Page ${profile.pages.length + 1}`, template?.rows ?? 3, template?.cols ?? 5)
      );
      return next;
    }

    case 'renamePage': {
      const next = clone(state);
      const found = findPage(next, action.pageId);
      if (found) found.page.name = action.name.trim().slice(0, 40) || found.page.name;
      return next;
    }

    case 'resizePage': {
      const next = clone(state);
      const found = findPage(next, action.pageId);
      if (!found) return state;
      const rows = Math.min(Math.max(Math.round(action.rows), 1), 12);
      const cols = Math.min(Math.max(Math.round(action.cols), 1), 12);
      const old = found.page;
      const slots: (DeckButton | null)[] = new Array(rows * cols).fill(null);
      // Keep buttons in their row/column position where the new grid still has room.
      const overflow: DeckButton[] = [];
      for (let r = 0; r < old.rows; r++) {
        for (let c = 0; c < old.cols; c++) {
          const button = old.slots[r * old.cols + c];
          if (!button) continue;
          if (r < rows && c < cols) slots[r * cols + c] = button;
          else overflow.push(button);
        }
      }
      for (const button of overflow) {
        const free = slots.findIndex((s) => s === null);
        if (free >= 0) slots[free] = button;
      }
      old.rows = rows;
      old.cols = cols;
      old.slots = slots;
      return next;
    }

    case 'deletePage': {
      const next = clone(state);
      const found = findPage(next, action.pageId);
      if (!found || found.profile.pages.length <= 1) return state;
      found.profile.pages = found.profile.pages.filter((p) => p.id !== action.pageId);
      return next;
    }

    case 'placeButton': {
      const next = clone(state);
      const found = findPage(next, action.pageId);
      if (!found) return state;
      const index =
        action.index >= 0 && action.index < found.page.slots.length
          ? action.index
          : firstFreeSlot(found.page);
      if (index < 0) return state;
      found.page.slots[index] = clone(action.button);
      return next;
    }

    case 'updateButton': {
      const next = clone(state);
      const found = findButton(next, action.button.id);
      if (!found) return state;
      found.page.slots[found.index] = clone(action.button);
      return next;
    }

    case 'deleteButton': {
      const next = clone(state);
      const found = findButton(next, action.buttonId);
      if (!found) return state;
      found.page.slots[found.index] = null;
      return next;
    }

    case 'duplicateButton': {
      const next = clone(state);
      const found = findButton(next, action.buttonId);
      if (!found) return state;
      const free = firstFreeSlot(found.page);
      if (free < 0) return state;
      const copy = clone(found.button);
      copy.id = uid('btn');
      copy.name = `${found.button.name} copy`;
      copy.globalHotkey = ''; // never duplicate a hotkey into a conflict
      copy.useCount = 0;
      copy.lastUsed = null;
      for (const act of [...copy.actions, ...copy.holdActions]) act.id = uid('act');
      found.page.slots[free] = copy;
      return next;
    }

    case 'moveButton': {
      const next = clone(state);
      const from = findPage(next, action.fromPageId);
      const to = findPage(next, action.toPageId);
      if (!from || !to) return state;
      if (action.fromIndex < 0 || action.fromIndex >= from.page.slots.length) return state;
      if (action.toIndex < 0 || action.toIndex >= to.page.slots.length) return state;
      const moving = from.page.slots[action.fromIndex];
      const target = to.page.slots[action.toIndex];
      to.page.slots[action.toIndex] = moving;
      from.page.slots[action.fromIndex] = target ?? null;
      return next;
    }

    case 'recordUse': {
      const next = clone(state);
      const found = findButton(next, action.buttonId);
      if (!found) return state;
      const now = Date.now();
      found.button.useCount += 1;
      found.button.lastUsed = now;
      next.activity = [
        {
          ts: now,
          buttonId: found.button.id,
          name: found.button.name,
          emoji: found.button.emoji,
          source: action.source ?? 'screen',
          hold: action.hold ?? false
        },
        ...(next.activity ?? [])
      ].slice(0, MAX_ACTIVITY);
      return next;
    }

    case 'setCounter': {
      const value = Math.max(-1e9, Math.min(1e9, Math.round(Number(action.value) || 0)));
      return { ...state, counters: { ...(state.counters ?? {}), [action.name]: value } };
    }

    case 'clearActivity': {
      if (!state.activity?.length) return state;
      return { ...state, activity: [] };
    }

    case 'addSounds': {
      const next = clone(state);
      const known = new Set(next.sounds.map((s) => s.path.toLowerCase()));
      for (const sound of action.sounds) {
        if (known.has(sound.path.toLowerCase())) continue;
        next.sounds.push(clone(sound));
        known.add(sound.path.toLowerCase());
      }
      return next;
    }

    case 'updateSound': {
      const next = clone(state);
      const index = next.sounds.findIndex((s) => s.id === action.sound.id);
      if (index < 0) return state;
      next.sounds[index] = clone(action.sound);
      return next;
    }

    case 'deleteSound': {
      const next = clone(state);
      next.sounds = next.sounds.filter((s) => s.id !== action.soundId);
      return next;
    }

    case 'setSettings':
      return { ...clone(state), settings: clone(action.settings) };

    default:
      return state;
  }
}

export function activeProfile(data: AppData): Profile {
  return data.profiles.find((p) => p.id === data.activeProfileId) ?? data.profiles[0];
}

export function newButtonDraft(name = 'New button'): DeckButton {
  return createButton({ name });
}
