import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createButton,
  createPage,
  defaultData,
  reducer,
  activeProfile,
  sanitizeAppData
} from './.build/bundle.mjs';

const run = (state, ...actions) => actions.reduce((s, a) => reducer(s, a), state);

test('a fresh install has one profile with a page and a starter layout', () => {
  const data = defaultData();
  assert.equal(data.profiles.length, 1);
  assert.ok(data.profiles[0].pages.length >= 1);
  assert.equal(data.activeProfileId, data.profiles[0].id);
});

test('profiles can be created, renamed, duplicated, switched and deleted', () => {
  let data = defaultData();
  const firstId = data.profiles[0].id;

  data = run(data, { kind: 'addProfile', name: 'Gaming' });
  assert.equal(data.profiles.length, 2);
  assert.equal(activeProfile(data).name, 'Gaming', 'a new profile becomes the active one');

  const gamingId = data.activeProfileId;
  data = run(data, { kind: 'renameProfile', profileId: gamingId, name: 'Late night' });
  assert.equal(activeProfile(data).name, 'Late night');

  data = run(data, { kind: 'duplicateProfile', profileId: gamingId });
  assert.equal(data.profiles.length, 3);
  const copy = data.profiles[2];
  assert.equal(copy.name, 'Late night copy');
  assert.notEqual(copy.id, gamingId, 'the copy gets its own id');
  assert.notEqual(copy.pages[0].id, data.profiles[1].pages[0].id, 'pages are given new ids too');

  data = run(data, { kind: 'selectProfile', profileId: firstId });
  assert.equal(data.activeProfileId, firstId);

  data = run(data, { kind: 'deleteProfile', profileId: firstId });
  assert.equal(data.profiles.length, 2);
  assert.notEqual(data.activeProfileId, firstId, 'deleting the active profile picks another one');
});

test('the last profile cannot be deleted', () => {
  let data = defaultData();
  data = run(data, { kind: 'deleteProfile', profileId: data.profiles[0].id });
  assert.equal(data.profiles.length, 1, 'the app always keeps at least one profile');
});

test('switching to a profile that does not exist changes nothing', () => {
  const data = defaultData();
  const after = reducer(data, { kind: 'selectProfile', profileId: 'nope' });
  assert.equal(after.activeProfileId, data.activeProfileId);
});

test('buttons can be placed, edited, duplicated, moved and deleted', () => {
  let data = defaultData();
  const pageId = activeProfile(data).pages[0].id;
  const button = createButton({ name: 'Airhorn', emoji: 'X' });

  data = run(data, { kind: 'placeButton', pageId, index: 7, button });
  assert.equal(activeProfile(data).pages[0].slots[7].name, 'Airhorn');

  data = run(data, { kind: 'updateButton', button: { ...button, name: 'Big airhorn' } });
  assert.equal(activeProfile(data).pages[0].slots[7].name, 'Big airhorn');

  data = run(data, { kind: 'duplicateButton', buttonId: button.id });
  const copies = activeProfile(data).pages[0].slots.filter((s) => s?.name === 'Big airhorn copy');
  assert.equal(copies.length, 1);
  assert.notEqual(copies[0].id, button.id);
  assert.equal(copies[0].globalHotkey, '', 'a duplicate never inherits the global shortcut');

  data = run(data, { kind: 'moveButton', fromPageId: pageId, fromIndex: 7, toPageId: pageId, toIndex: 9 });
  assert.equal(activeProfile(data).pages[0].slots[9].name, 'Big airhorn');
  assert.equal(activeProfile(data).pages[0].slots[7], null);

  data = run(data, { kind: 'deleteButton', buttonId: button.id });
  assert.equal(activeProfile(data).pages[0].slots[9], null);
});

test('dragging one button onto another swaps them', () => {
  let data = defaultData();
  const pageId = activeProfile(data).pages[0].id;
  const a = createButton({ name: 'A' });
  const b = createButton({ name: 'B' });

  data = run(
    data,
    { kind: 'placeButton', pageId, index: 0, button: a },
    { kind: 'placeButton', pageId, index: 1, button: b },
    { kind: 'moveButton', fromPageId: pageId, fromIndex: 0, toPageId: pageId, toIndex: 1 }
  );

  const slots = activeProfile(data).pages[0].slots;
  assert.equal(slots[0].name, 'B');
  assert.equal(slots[1].name, 'A');
});

test('moving to an index outside the grid is ignored', () => {
  let data = defaultData();
  const pageId = activeProfile(data).pages[0].id;
  const before = JSON.stringify(data);
  data = run(data, { kind: 'moveButton', fromPageId: pageId, fromIndex: 0, toPageId: pageId, toIndex: 999 });
  assert.equal(JSON.stringify(data), before);
});

test('usage counters increase when a button runs', () => {
  let data = defaultData();
  const pageId = activeProfile(data).pages[0].id;
  const button = createButton({ name: 'Counter' });
  data = run(data, { kind: 'placeButton', pageId, index: 0, button }, { kind: 'recordUse', buttonId: button.id });
  const stored = activeProfile(data).pages[0].slots[0];
  assert.equal(stored.useCount, 1);
  assert.ok(stored.lastUsed > 0);
});

test('resizing a page keeps buttons in place and rescues the ones that no longer fit', () => {
  let data = defaultData();
  const profileId = data.activeProfileId;
  data = run(data, { kind: 'addPage', profileId, name: 'Wide' });
  const page = activeProfile(data).pages.at(-1);

  const corner = createButton({ name: 'Corner' });
  const edge = createButton({ name: 'Edge' });
  data = run(
    data,
    { kind: 'placeButton', pageId: page.id, index: 0, button: corner },
    { kind: 'placeButton', pageId: page.id, index: page.cols * 3 - 1, button: edge },
    { kind: 'resizePage', pageId: page.id, rows: 2, cols: 2 }
  );

  const resized = activeProfile(data).pages.at(-1);
  assert.equal(resized.slots.length, 4);
  assert.equal(resized.slots[0].name, 'Corner', 'a button in range keeps its position');
  const names = resized.slots.filter(Boolean).map((b) => b.name);
  assert.ok(names.includes('Edge'), 'a button pushed out of range is moved to a free slot, not lost');
});

test('the last page of a profile cannot be deleted', () => {
  let data = defaultData();
  const profile = activeProfile(data);
  for (const page of profile.pages.slice(1)) {
    data = run(data, { kind: 'deletePage', pageId: page.id });
  }
  const remaining = activeProfile(data).pages;
  data = run(data, { kind: 'deletePage', pageId: remaining[0].id });
  assert.equal(activeProfile(data).pages.length, 1);
});

test('sounds are added without duplicates and can be edited or removed', () => {
  let data = defaultData();
  const sound = { id: 's1', name: 'Airhorn', path: '/tmp/air.mp3', volume: 0.5, addedAt: 1, tags: [] };

  data = run(data, { kind: 'addSounds', sounds: [sound] }, { kind: 'addSounds', sounds: [{ ...sound, id: 's2' }] });
  assert.equal(data.sounds.length, 1, 'the same file is not added twice');

  data = run(data, { kind: 'updateSound', sound: { ...sound, name: 'Horn', volume: 0.9 } });
  assert.equal(data.sounds[0].name, 'Horn');
  assert.equal(data.sounds[0].volume, 0.9);

  data = run(data, { kind: 'deleteSound', soundId: 's1' });
  assert.equal(data.sounds.length, 0);
});

test('everything survives a save and reload cycle', () => {
  let data = defaultData();
  const pageId = activeProfile(data).pages[0].id;
  const button = createButton({ name: 'Going live', globalHotkey: 'Ctrl+Alt+1' });
  button.actions.push({
    id: 'a1',
    type: 'delay',
    enabled: true,
    delayBeforeMs: 0,
    delayAfterMs: 0,
    continueOnError: false,
    config: { ms: 2500 }
  });

  data = run(
    data,
    { kind: 'placeButton', pageId, index: 3, button },
    { kind: 'addSounds', sounds: [{ id: 's1', name: 'Air', path: '/tmp/a.mp3', volume: 0.4, addedAt: 1, tags: [] }] },
    { kind: 'setSettings', settings: { ...data.settings, obs: { ...data.settings.obs, port: 4460 } } }
  );

  // This is exactly what the store does: serialise to disk, read back, sanitise.
  const reloaded = sanitizeAppData(JSON.parse(JSON.stringify(data)));

  const restored = activeProfile(reloaded).pages[0].slots[3];
  assert.equal(restored.name, 'Going live');
  assert.equal(restored.globalHotkey, 'Ctrl+Alt+1');
  assert.equal(restored.actions[0].config.ms, 2500);
  assert.equal(reloaded.sounds[0].path, '/tmp/a.mp3');
  assert.equal(reloaded.settings.obs.port, 4460);
  assert.equal(reloaded.activeProfileId, data.activeProfileId);
});

test('a page always has exactly rows x cols slots', () => {
  const page = createPage('Test', 4, 6);
  assert.equal(page.slots.length, 24);
  assert.ok(page.slots.every((s) => s === null));
});
