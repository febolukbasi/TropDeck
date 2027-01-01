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

/** A fake pad: push() sends a line to the app, end() acts like pulling the cable out. */
function fakePort({ writeFails = false } = {}) {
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
          port.written.push(new TextDecoder().decode(b));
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

test('"connected" only after the pad answers, and pulling the cable out is noticed', async () => {
  const port = fakePort();
  const { link, get } = await connectTo(port);
  assert.equal(get().status, 'searching'); // port open, no hello yet
  assert.ok(port.written.some((l) => l.startsWith('PING')));
  port.push('TROPDECK HELLO keys=16 rows=4 cols=4 fw=1');
  await wait(20);
  assert.equal(get().status, 'connected');
  port.end(); // cable out: the stream just ends, no error
  await wait(30);
  assert.equal(get().status, 'searching');
  assert.match(get().message, /Lost the pad/);
  link.stop();
});

test('a pad that never answers is dropped and retried', async () => {
  PadLink.HELLO_TIMEOUT_MS = 60;
  const { link, get } = await connectTo(fakePort());
  await wait(120);
  assert.equal(get().status, 'searching');
  assert.match(get().message, /did not answer/);
  link.stop();
  PadLink.HELLO_TIMEOUT_MS = 4000;
});

test('a failed send (pad unplugged or replugged) drops the connection', async () => {
  const { link, get } = await connectTo(fakePort({ writeFails: true }));
  await wait(30);
  assert.equal(get().status, 'searching');
  assert.match(get().message, /Lost the pad/);
  link.stop();
});
