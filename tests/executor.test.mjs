import test, { beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { MacroExecutor, actionRegistry, createButton } from './.build/bundle.mjs';

// The executor runs in the renderer, so give it the small slice of `window` it uses.
globalThis.window = {
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (id) => clearTimeout(id),
  tropdeck: { logs: { write: async () => undefined } }
};

const ctx = { sounds: [], settings: { audio: {} }, navigate: () => undefined };

let trace = [];
const originals = new Map();

/** Replaces a real handler with a recorder so nothing touches the OS during tests. */
function stub(type, run) {
  if (!originals.has(type)) originals.set(type, actionRegistry.get(type));
  actionRegistry.set(type, {
    type,
    label: type,
    describe: () => type,
    run: run ?? (async () => trace.push(type))
  });
}

function restore() {
  for (const [type, handler] of originals) actionRegistry.set(type, handler);
  originals.clear();
}

function action(type, config = {}, extra = {}) {
  return {
    id: `act_${Math.random().toString(36).slice(2)}`,
    type,
    enabled: true,
    delayBeforeMs: 0,
    delayAfterMs: 0,
    continueOnError: false,
    config,
    ...extra
  };
}

beforeEach(() => {
  trace = [];
  restore();
});

test('a multi-step macro runs its steps in order', async () => {
  stub('url', async () => trace.push('url'));
  stub('clipboard', async () => trace.push('clipboard'));
  stub('launch', async () => trace.push('launch'));

  const button = createButton({ name: 'Going live' });
  button.actions = [action('url'), action('clipboard'), action('launch')];

  const report = await new MacroExecutor().run(button, ctx);

  assert.deepEqual(trace, ['url', 'clipboard', 'launch']);
  assert.equal(report.ok, true);
  assert.deepEqual(report.errors, []);
  restore();
});

test('disabled steps are skipped', async () => {
  stub('url', async () => trace.push('url'));
  stub('clipboard', async () => trace.push('clipboard'));

  const button = createButton({ name: 'Partly off' });
  button.actions = [action('url'), action('clipboard', {}, { enabled: false }), action('url')];

  await new MacroExecutor().run(button, ctx);
  assert.deepEqual(trace, ['url', 'url']);
  restore();
});

test('delay actions really wait', async () => {
  const button = createButton({ name: 'Waiter' });
  button.actions = [action('delay', { ms: 120 })];

  const started = Date.now();
  const report = await new MacroExecutor().run(button, ctx);
  const elapsed = Date.now() - started;

  assert.equal(report.ok, true);
  assert.ok(elapsed >= 100, `expected at least 100ms, waited ${elapsed}ms`);
});

test('per-step delays before and after are honoured', async () => {
  stub('url');
  const button = createButton({ name: 'Padded' });
  button.actions = [action('url', {}, { delayBeforeMs: 60, delayAfterMs: 60 })];

  const started = Date.now();
  await new MacroExecutor().run(button, ctx);
  assert.ok(Date.now() - started >= 110);
  restore();
});

test('a failing step stops the macro when stop-on-error is set', async () => {
  stub('url', async () => {
    trace.push('url');
    throw new Error('OBS is not connected.');
  });
  stub('clipboard', async () => trace.push('clipboard'));

  const button = createButton({ name: 'Breaks early', stopOnError: true });
  button.actions = [action('url'), action('clipboard')];

  const report = await new MacroExecutor().run(button, ctx);

  assert.deepEqual(trace, ['url'], 'the later step never ran');
  assert.equal(report.ok, false);
  assert.equal(report.errors.length, 1);
  assert.match(report.errors[0], /OBS is not connected/);
  restore();
});

test('a failing step is skipped when the macro is set to continue', async () => {
  stub('url', async () => {
    throw new Error('missing file');
  });
  stub('clipboard', async () => trace.push('clipboard'));

  const button = createButton({ name: 'Keeps going', stopOnError: false });
  button.actions = [action('url'), action('clipboard')];

  const report = await new MacroExecutor().run(button, ctx);

  assert.deepEqual(trace, ['clipboard'], 'the rest of the macro still ran');
  assert.equal(report.ok, false, 'the failure is still reported');
  restore();
});

test('a single step can opt out of stop-on-error', async () => {
  stub('url', async () => {
    throw new Error('nope');
  });
  stub('clipboard', async () => trace.push('clipboard'));

  const button = createButton({ name: 'Mixed policy', stopOnError: true });
  button.actions = [action('url', {}, { continueOnError: true }), action('clipboard')];

  await new MacroExecutor().run(button, ctx);
  assert.deepEqual(trace, ['clipboard']);
  restore();
});

test('a running macro can be stopped part way through', async () => {
  stub('url', async () => trace.push('url'));

  const button = createButton({ name: 'Long one' });
  button.actions = [action('delay', { ms: 400 }), action('url')];

  const executor = new MacroExecutor();
  const promise = executor.run(button, ctx);
  setTimeout(() => executor.stop(button.id), 60);
  const report = await promise;

  assert.equal(report.cancelled, true);
  assert.deepEqual(trace, [], 'the step after the delay never ran');
  assert.equal(executor.isRunning(button.id), false, 'the job is cleaned up');
  restore();
});

test('rapid clicks do not start the macro twice', async () => {
  stub('url', async () => {
    trace.push('url');
    await new Promise((r) => setTimeout(r, 80));
  });

  const button = createButton({ name: 'Spam me', preventDoubleRun: true });
  button.actions = [action('url')];

  const executor = new MacroExecutor();
  const [first, second, third] = await Promise.all([
    executor.run(button, ctx),
    executor.run(button, ctx),
    executor.run(button, ctx)
  ]);

  assert.equal(trace.length, 1, 'only one run happened');
  assert.equal(first.ok, true);
  assert.match(second.errors[0] ?? third.errors[0], /already running/);
  restore();
});

test('a button with no actions reports it instead of failing silently', async () => {
  const button = createButton({ name: 'Empty' });
  const report = await new MacroExecutor().run(button, ctx);
  assert.equal(report.ok, false);
  assert.match(report.errors[0], /no actions yet/);
});

test('a turned-off button does not run', async () => {
  stub('url');
  const button = createButton({ name: 'Off', enabled: false });
  button.actions = [action('url')];

  const report = await new MacroExecutor().run(button, ctx);
  assert.equal(report.ok, false);
  assert.deepEqual(trace, []);
  restore();
});

test('an action type the app does not know is reported, not crashed on', async () => {
  const button = createButton({ name: 'From the future', stopOnError: false });
  button.actions = [action('quantum-teleport')];

  const report = await new MacroExecutor().run(button, ctx);
  assert.equal(report.ok, false);
  assert.match(report.errors[0], /not supported/);
});

test('progress is reported while the macro runs and cleared afterwards', async () => {
  stub('url', async () => new Promise((r) => setTimeout(r, 60)));

  const button = createButton({ name: 'Three steps' });
  button.actions = [action('url'), action('url'), action('url')];

  const executor = new MacroExecutor();
  const seen = [];
  const unsubscribe = executor.subscribe((list) => seen.push(list.map((r) => `${r.step}/${r.total}`).join()));

  await executor.run(button, ctx);
  unsubscribe();

  assert.ok(seen.includes('1/3'));
  assert.ok(seen.includes('3/3'));
  assert.equal(seen.at(-1), '', 'the deck stops showing it as running when it finishes');
  restore();
});

test('stopping everything cancels every running macro', async () => {
  const executor = new MacroExecutor();
  const a = createButton({ name: 'A' });
  const b = createButton({ name: 'B' });
  a.actions = [action('delay', { ms: 500 })];
  b.actions = [action('delay', { ms: 500 })];

  const runs = Promise.all([executor.run(a, ctx), executor.run(b, ctx)]);
  setTimeout(() => executor.stopAll(), 50);
  const reports = await runs;

  assert.ok(reports.every((r) => r.cancelled));
});
