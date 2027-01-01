import test from 'node:test';
import assert from 'node:assert/strict';

// PadLink uses window timers and navigator.serial; give it both.
globalThis.window ??= globalThis;
const listeners = {};
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { serial: { getPorts: async () => [], requestPort: async () => null, addEventListener: (t, f) => (listeners[t] = f) } }
});
const { PadLink } = await import('./.build/bundle.mjs');
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * A fake pad: push() sends a line to the app, end() acts like pulling the cable out.
 * With firmware, it behaves like code.py: HELLO only after appTimeout ms without a PING.
 */
function fakePort({ writeFails = false, firmware = null } = {}) {
  let lastPing = firmware?.stillConnected ? Date.now() : -1e9;
  let saidHello = Boolean(firmware?.stillConnected);
  let pending = null;
  const queue = [];
  let ended = false;
  const enc = new TextEncoder();
  const port = {
    written: [],
    getInfo: () => ({ usbVendorId: 0x239a }),
    open: async () => {},
    close: async () => {},
    setSignals: async () => {},
    writable: {
      getWriter: () => ({
        write: async (b) => {
          if (writeFails) throw new Error('device lost');
          const line = new TextDecoder().decode(b);
          port.written.push(line);
          if (firmware && line.startsWith('PING')) {
            if (Date.now() - lastPing >= firmware.appTimeout) saidHello = false;
            lastPing = Date.now();
            if (!saidHello) {
              saidHello = true;
              setTimeout(() => port.push('TROPDECK HELLO keys=16 rows=4 cols=4 fw=1'), 1);
            }
          }
        },
        releaseLock() {}
      })
    },
    readable: {
      getReader: () => ({
        read: () =>
          queue.length ? Promise.resolve(queue.shift()) : ended ? Promise.resolve({ done: true }) : new Promise((r) => (pending = r)),
        releaseLock() {},
        cancel: async () => {}
      })
    },
    push(line) {
      const chunk = { value: enc.encode(line + '\n'), done: false };
      pending ? (pending(chunk), (pending = null)) : queue.push(chunk);
    },
    end() {
      ended = true;
      port.readable = null;
      if (pending) pending({ done: true }), (pending = null);
    }
  };
  return port;
}

async function connectTo(port) {
  navigator.serial.getPorts = async () => [port];
  const link = new PadLink();
  let state;
  link.subscribe((s) => (state = s));
  await link.start();
  await wait(20);
  return { link, get: () => state };
}

test('connected as soon as the port is open, and pulling the cable out is noticed', async () => {
  const port = fakePort({ firmware: { appTimeout: 100 } });
  const { link, get } = await connectTo(port);
  assert.equal(get().status, 'connected');
  assert.ok(port.written.some((l) => l.startsWith('PING')));
  await wait(20);
  assert.match(get().message, /firmware v1/); // the hello only adds detail
  port.end(); // cable out: the stream just ends, no error
  await wait(30);
  assert.equal(get().status, 'searching');
  assert.match(get().message, /Lost the pad/);
  link.stop();
});

test('regression (1.4.1): a Pico that does not say hello again stays connected, no reconnect loop', async () => {
  // Like the real firmware right after a quick reconnect: it still thinks the app is there, so no HELLO.
  const port = fakePort({ firmware: { appTimeout: 10_000, stillConnected: true } });
  const { link, get } = await connectTo(port);
  const seen = new Set();
  const unsub = link.subscribe((s) => seen.add(s.status));
  await wait(300);
  assert.equal(get().status, 'connected');
  assert.ok(!seen.has('searching'), 'it dropped the connection although the pad was fine');
  unsub?.();
  link.stop();
});

test('a failed send (pad unplugged or replugged) drops the connection', async () => {
  const { link, get } = await connectTo(fakePort({ writeFails: true }));
  await wait(30);
  assert.equal(get().status, 'searching');
  assert.match(get().message, /Lost the pad/);
  link.stop();
});

test('Windows-style unplug: old port goes silent (no error), replug is a new port -> reconnects to it', async () => {
  PadLink.PING_MS = 20;
  PadLink.RETRY_MS = 30;
  const first = fakePort({ firmware: { appTimeout: 100 } });
  let listed = [first];
  navigator.serial.getPorts = async () => listed;
  const link = new PadLink();
  let state;
  link.subscribe((s) => (state = s));
  await link.start();
  await wait(100); // a few pings: the list has shown our port
  assert.equal(state.status, 'connected');
  const messages = [];
  link.subscribe((s) => messages.push(s.message));
  listed = []; // unplugged: Windows drops it from the list, but the old port just hangs
  await wait(150);
  assert.equal(state.status, 'searching');
  assert.ok(messages.some((m) => /Lost the pad/.test(m)), 'it noticed the pad was gone');
  const second = fakePort({ firmware: { appTimeout: 100 } });
  listed = [second]; // plugged back in: a brand-new port
  await wait(150);
  assert.equal(state.status, 'connected');
  assert.ok(second.written.some((l) => l.startsWith('PING')), 'the app talks to the new port');
  assert.match(state.message, /firmware v1/);
  link.stop();
});

test('if Windows never lists the pad, the check stays off (no reconnect loop)', async () => {
  PadLink.PING_MS = 20;
  const port = fakePort({ firmware: { appTimeout: 100 } });
  navigator.serial.getPorts = async () => [port];
  const link = new PadLink();
  const seen = new Set();
  let state;
  link.subscribe((s) => {
    state = s;
    seen.add(s.status);
  });
  await link.start(); // found once via the list...
  await wait(20);
  navigator.serial.getPorts = async () => []; // ...but after that the list is always empty
  seen.clear();
  await wait(200);
  // The list showed our port only at connect time, not during a check, so the check never armed.
  assert.equal(state.status, 'connected');
  assert.ok(!seen.has('searching'));
  link.stop();
  PadLink.PING_MS = 1000;
  PadLink.RETRY_MS = 2500;
});
