import test from 'node:test';
import assert from 'node:assert/strict';
import {
  parseLine,
  LineSplitter,
  toHex,
  padKeyToSlot,
  slotToPadKey,
  liveState,
  createButton,
  createAction,
  ACTION_DEFAULT_CONFIG,
  defaultData,
  reducer,
  sanitizeAppData,
  sanitizeButton
} from './.build/bundle.mjs';

const pad = { rows: 4, cols: 4, rotation: 0 };
const page4 = { rows: 4, cols: 4 };

test('firmware messages are parsed and junk is ignored', () => {
  assert.deepEqual(parseLine('KEY 3 DOWN'), { kind: 'key', key: 3, down: true });
  assert.deepEqual(parseLine('KEY 15 UP\r'), { kind: 'key', key: 15, down: false });
  assert.deepEqual(parseLine('TROPDECK HELLO keys=16 rows=4 cols=4 fw=1'), { kind: 'hello', keys: 16, rows: 4, cols: 4, fw: 1 });
  assert.equal(parseLine('Auto-reload is on.'), null);
  assert.equal(parseLine('KEY x DOWN'), null);
  assert.equal(parseLine(''), null);
});

test('serial chunks split into whole lines across reads', () => {
  const s = new LineSplitter();
  assert.deepEqual(s.push('KEY 1 DO'), []);
  assert.deepEqual(s.push('WN\r\nKEY 1 UP\nKEY'), ['KEY 1 DOWN', 'KEY 1 UP']);
  assert.deepEqual(s.push(' 2 DOWN\n'), ['KEY 2 DOWN']);
});

test('colours become LED hex and bad colours turn the key off', () => {
  assert.equal(toHex('#86cf6e'), '86CF6E');
  assert.equal(toHex('nope'), '000000');
});

test('pad keys map onto the top-left of the page, in every orientation', () => {
  assert.equal(padKeyToSlot(0, pad, page4), 0);
  assert.equal(padKeyToSlot(5, pad, page4), 5);
  assert.equal(padKeyToSlot(5, pad, { rows: 3, cols: 5 }), 6); // row 1, col 1 on a 5-wide page
  assert.equal(padKeyToSlot(3, pad, { rows: 4, cols: 2 }), null); // column 3 is off the page
  assert.equal(padKeyToSlot(0, { ...pad, rotation: 180 }, page4), 15);
  assert.equal(padKeyToSlot(0, { ...pad, rotation: 90 }, page4), 3);
  assert.equal(padKeyToSlot(0, { ...pad, rotation: 270 }, page4), 12);
  for (const rotation of [0, 90, 180, 270]) {
    const p = { ...pad, rotation };
    const seen = new Set();
    for (let k = 0; k < 16; k++) seen.add(padKeyToSlot(k, p, page4));
    assert.equal(seen.size, 16, `rotation ${rotation} must be one-to-one`);
    for (let slot = 0; slot < 16; slot++) assert.equal(padKeyToSlot(slotToPadKey(slot, p, page4), p, page4), slot);
  }
});

const obs = (patch = {}) => ({
  status: 'connected', message: '', scenes: [], currentScene: 'Live', inputs: [], sceneItems: {},
  streaming: false, recording: false, recordPaused: false, transitions: [], mutedInputs: [], ...patch
});
const obsButton = (config) => {
  const b = createButton();
  b.actions.push({ ...createAction('obs'), config: { ...ACTION_DEFAULT_CONFIG.obs, ...config } });
  return b;
};

test('OBS buttons know when their scene, mute or output is on', () => {
  assert.equal(liveState(obsButton({ command: 'setScene', sceneName: 'Live' }), obs()).on, true);
  assert.equal(liveState(obsButton({ command: 'setScene', sceneName: 'BRB' }), obs()).on, false);
  assert.equal(liveState(obsButton({ command: 'toggleInputMute', inputName: 'Mic' }), obs({ mutedInputs: ['Mic'] })).on, true);
  assert.equal(liveState(obsButton({ command: 'toggleRecord' }), obs({ recording: true })).on, true);
  assert.equal(liveState(obsButton({ command: 'toggleStream' }), obs()).on, false);
  assert.equal(liveState(obsButton({ command: 'setScene', sceneName: 'Live' }), obs({ status: 'disconnected' })), null);
  assert.equal(liveState(createButton(), obs()), null);
});

test('presses are recorded as activity, newest first, capped, and can be cleared', () => {
  let data = defaultData();
  const button = data.profiles[0].pages[0].slots[0];
  data = reducer(data, { kind: 'recordUse', buttonId: button.id, source: 'pad', hold: true });
  data = reducer(data, { kind: 'recordUse', buttonId: button.id });
  assert.equal(data.activity.length, 2);
  assert.equal(data.activity[0].source, 'screen');
  assert.equal(data.activity[1].source, 'pad');
  assert.equal(data.activity[1].hold, true);
  for (let i = 0; i < 400; i++) data = reducer(data, { kind: 'recordUse', buttonId: button.id });
  assert.equal(data.activity.length, 300);
  data = reducer(data, { kind: 'clearActivity' });
  assert.equal(data.activity.length, 0);
});

test('hold actions and pad settings survive a save and reload, and bad values are repaired', () => {
  const data = defaultData();
  const brb = data.profiles[0].pages[0].slots[2];
  assert.equal(brb.holdActions.length, 1, 'starter BRB has a hold action');
  const reloaded = sanitizeAppData(JSON.parse(JSON.stringify(data)));
  assert.equal(reloaded.profiles[0].pages[0].slots[2].holdActions.length, 1);
  assert.deepEqual(reloaded.settings.hardware, data.settings.hardware);

  const messy = sanitizeAppData({ settings: { hardware: { rotation: 45, brightness: 99, rows: 0 } }, activity: [{ nope: 1 }, { ts: 1, buttonId: 'b', source: 'evil' }] });
  assert.equal(messy.settings.hardware.rotation, 90); // falls back to the default (cable away from you)
  assert.equal(messy.settings.hardware.brightness, 31);
  assert.equal(messy.settings.hardware.rows, 1);
  assert.equal(messy.activity.length, 1);
  assert.equal(messy.activity[0].source, 'screen');

  const old = sanitizeButton({ name: 'From StreamHUD', actions: [] });
  assert.deepEqual(old.holdActions, []);
  assert.equal(old.holdMs, 500);
});

test('duplicating a button gives its hold steps fresh ids', () => {
  let data = defaultData();
  const brb = data.profiles[0].pages[0].slots[2];
  data = reducer(data, { kind: 'duplicateButton', buttonId: brb.id });
  const copy = data.profiles[0].pages[0].slots.find((s) => s && s.name === 'BRB copy');
  assert.ok(copy);
  assert.notEqual(copy.holdActions[0].id, brb.holdActions[0].id);
});
