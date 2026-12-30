import test from 'node:test';
import assert from 'node:assert/strict';
import {
  PRESETS,
  buildPreset,
  sanitizeProfile,
  sanitizeAction,
  sanitizeAppData,
  isSafeUrl,
  reducer,
  defaultData,
  nextCount,
  counterText,
  textFilePath
} from './.build/bundle.mjs';

test('every preset builds a valid profile that survives a save and reload unchanged', () => {
  assert.ok(PRESETS.length >= 5);
  for (const preset of PRESETS) {
    const profile = preset.build();
    const reloaded = sanitizeProfile(JSON.parse(JSON.stringify(profile)));
    const plain = (x) => JSON.parse(JSON.stringify(x));
    assert.deepEqual(plain(reloaded), plain(profile), `${preset.id} changed after a reload`);
    const buttons = profile.pages.flatMap((p) => p.slots).filter(Boolean);
    assert.ok(buttons.length >= 6, `${preset.id} has too few buttons`);
    for (const b of buttons) {
      assert.ok(b.actions.length > 0, `${preset.id}: "${b.name}" does nothing`);
      for (const a of b.actions) {
        if (a.type === 'url') assert.ok(isSafeUrl(a.config.url), `${preset.id}: unsafe link ${a.config.url}`);
      }
    }
  }
});

test('adding a preset twice gives two separate profiles with fresh ids', () => {
  const a = buildPreset('music');
  const b = buildPreset('music');
  assert.notEqual(a.id, b.id);
  let state = defaultData();
  state = reducer(state, { kind: 'importProfile', profile: a });
  state = reducer(state, { kind: 'importProfile', profile: b });
  state = reducer(state, { kind: 'selectProfile', profileId: b.id });
  assert.equal(state.profiles.length, 3);
  assert.deepEqual(state.profiles.map((p) => p.name).slice(1), ['Music & media', 'Music & media (2)']);
  assert.equal(state.activeProfileId, b.id);
  assert.equal(buildPreset('nope'), null);
});

test('counter maths, text and storage', () => {
  assert.equal(nextCount(4, 'add', 1), 5);
  assert.equal(nextCount(4, 'subtract', 2), 2);
  assert.equal(nextCount(4, 'reset', 9), 0);
  assert.equal(nextCount(4, 'set', 10), 10);
  assert.equal(counterText('{name}: {count}', 'Deaths', 7), 'Deaths: 7');
  assert.equal(counterText('', 'Deaths', 7), '7');
  let s = reducer(defaultData(), { kind: 'setCounter', name: 'Deaths', value: 3 });
  assert.equal(s.counters.Deaths, 3);
  const reloaded = sanitizeAppData(JSON.parse(JSON.stringify(s)));
  assert.equal(reloaded.counters.Deaths, 3);
  assert.deepEqual(sanitizeAppData({}).counters, {});
  assert.deepEqual(sanitizeAppData({ counters: { a: 'x', b: 2.6, c: Infinity } }).counters, { b: 3 });
});

test('counter files must be full .txt paths; bad counter settings are repaired', () => {
  assert.equal(textFilePath('C:\\Users\\me\\deaths.txt'), 'C:\\Users\\me\\deaths.txt');
  assert.equal(textFilePath('/home/me/deaths.txt'), '/home/me/deaths.txt');
  assert.equal(textFilePath('deaths.txt'), '');
  assert.equal(textFilePath('C:\\Windows\\system32\\drivers\\etc\\hosts'), '');
  assert.equal(textFilePath('C:\\evil.bat'), '');
  const c = sanitizeAction({ type: 'counter', config: { name: '   ', op: 'explode', amount: -5, filePath: 'x.exe' } });
  assert.equal(c.config.name, 'Counter');
  assert.equal(c.config.op, 'add');
  assert.equal(c.config.amount, 1);
  assert.equal(c.config.filePath, '');
  const set = sanitizeAction({ type: 'counter', config: { op: 'set', amount: -5 } });
  assert.equal(set.config.amount, -5);
  assert.equal(sanitizeAction({ type: 'system', config: { command: 'format c:' } }).config.command, 'screenshot');
});

test('a "Go to page" step keeps its page after a save and reload', () => {
  const a = sanitizeAction({ type: 'navigate', config: { target: 'page', pageId: 'page_abc' } });
  assert.equal(a.config.pageId, 'page_abc');
  assert.equal(sanitizeAction({ type: 'navigate', config: { target: 'next' } }).config.pageId, undefined);
});

test('every step type the editor offers has a handler that can describe and run it', async () => {
  const { actionRegistry, createAction, ACTION_LABELS } = await import('./.build/bundle.mjs');
  for (const type of Object.keys(ACTION_LABELS)) {
    const handler = actionRegistry.get(type);
    assert.ok(handler, `no handler for step type "${type}"`);
    assert.equal(typeof handler.run, 'function');
    assert.equal(typeof handler.describe(createAction(type), { sounds: [] }), 'string');
  }
});

test('pressing a counter button really counts (through the step runner, like a key press)', async () => {
  const { MacroExecutor, buildPreset, defaultSettings } = await import('./.build/bundle.mjs');
  const tools = buildPreset('streamer-tools');
  const slots = tools.pages[0].slots;
  const plus = slots.find((b) => b?.name === 'Death +1');
  const minus = slots.find((b) => b?.name === 'Death −1');
  const reset = slots.find((b) => b?.name === 'Reset deaths');
  const counters = {};
  const ctx = {
    sounds: [],
    settings: defaultSettings(),
    navigate: () => {},
    getCounter: (n) => counters[n] ?? 0,
    setCounter: (n, v) => (counters[n] = v)
  };
  const ex = new MacroExecutor();
  for (let i = 0; i < 3; i++) assert.ok((await ex.run(plus, ctx)).ok);
  assert.equal(counters.Deaths, 3);
  assert.ok((await ex.run(minus, ctx)).ok);
  assert.equal(counters.Deaths, 2);
  assert.ok((await ex.run(reset, ctx)).ok);
  assert.equal(counters.Deaths, 0);
});
