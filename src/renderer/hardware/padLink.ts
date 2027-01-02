import { PadState } from '@shared/types';

/**
 * Talks to the TropDeck pad (Raspberry Pi Pico + RGB Keypad Base running firmware/code.py)
 * over USB serial using the Web Serial API that Electron exposes to the renderer.
 *
 * No native modules: the main process only grants serial permission (see main.ts).
 * The pad decides on its own whether the app is there, from the PINGs we send, so
 * closing the app drops the pad back to stand-alone keyboard mode within 3 seconds.
 */

/** USB vendor IDs used by CircuitPython on a Pico: Adafruit and Raspberry Pi. */
export const PAD_VENDOR_IDS = [0x239a, 0x2e8a];

type KeyListener = (key: number, down: boolean) => void;
type StateListener = (state: PadState) => void;

// Minimal typings for the parts of Web Serial we use (not in the DOM lib for every TS version).
interface SerialPortLike {
  open(options: { baudRate: number }): Promise<void>;
  close(): Promise<void>;
  readable: ReadableStream<Uint8Array> | null;
  writable: WritableStream<Uint8Array> | null;
  getInfo(): { usbVendorId?: number; usbProductId?: number };
  setSignals?(signals: { dataTerminalReady?: boolean }): Promise<void>;
}
interface SerialLike extends EventTarget {
  getPorts(): Promise<SerialPortLike[]>;
  requestPort(options?: { filters: { usbVendorId: number }[] }): Promise<SerialPortLike>;
}

function serialApi(): SerialLike | null {
  if (typeof navigator === 'undefined') return null;
  return ((navigator as unknown as { serial?: SerialLike }).serial ?? null) as SerialLike | null;
}

export function parseLine(line: string):
  | { kind: 'hello'; keys: number; rows: number; cols: number; fw: number }
  | { kind: 'key'; key: number; down: boolean }
  | null {
  const text = line.trim();
  const key = /^KEY (\d{1,2}) (DOWN|UP)$/.exec(text);
  if (key) return { kind: 'key', key: Number(key[1]), down: key[2] === 'DOWN' };
  if (text.startsWith('TROPDECK HELLO')) {
    const val = (name: string, fallback: number) => {
      const m = new RegExp(`${name}=(\\d+)`).exec(text);
      return m ? Number(m[1]) : fallback;
    };
    return { kind: 'hello', keys: val('keys', 16), rows: val('rows', 4), cols: val('cols', 4), fw: val('fw', 1) };
  }
  return null;
}

/** Splits a byte stream into lines, carrying partial lines between chunks. */
export class LineSplitter {
  private buffer = '';
  push(chunk: string): string[] {
    this.buffer += chunk;
    const parts = this.buffer.split(/\r?\n/);
    this.buffer = parts.pop() ?? '';
    if (this.buffer.length > 2048) this.buffer = '';
    return parts.filter((p) => p.length > 0);
  }
}

export function toHex(color: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(color.trim());
  return m ? m[1].toUpperCase() : '000000';
}

export class PadLink {
  private port: SerialPortLike | null = null;
  private reader: ReadableStreamDefaultReader<Uint8Array> | null = null;
  private writer: WritableStreamDefaultWriter<Uint8Array> | null = null;
  private pingTimer: number | null = null;
  private retryTimer: number | null = null;
  private wanted = false;
  private lastLeds = '';
  private encoder = new TextEncoder();
  private keyListeners = new Set<KeyListener>();
  private stateListeners = new Set<StateListener>();
  private state: PadState = { status: 'off', message: 'Pad link is off', keys: 0, held: [], lastKey: null };

  constructor() {
    const serial = serialApi();
    serial?.addEventListener('connect', (e) => {
      if (!this.wanted) return;
      // A pad plugged in while we hold another port: ours is a dead leftover (one pad per PC).
      if (this.port && (e as Event).target !== (this.port as unknown)) void this.drop('Pad plugged in again. Reconnecting…');
      else if (!this.port) void this.connect();
    });
    serial?.addEventListener('disconnect', () => {
      if (this.port) void this.drop('Pad unplugged. Plug it back in and it reconnects by itself.');
    });
  }

  getState(): PadState {
    return this.state;
  }

  onKey(listener: KeyListener): () => void {
    this.keyListeners.add(listener);
    return () => this.keyListeners.delete(listener);
  }

  subscribe(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    listener(this.state);
    return () => this.stateListeners.delete(listener);
  }

  private set(patch: Partial<PadState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.stateListeners) l(this.state);
  }

  /** Starts looking for the pad and keeps reconnecting until stop() is called. */
  async start(): Promise<void> {
    this.wanted = true;
    if (!serialApi()) {
      this.set({ status: 'unsupported', message: 'USB serial is not available in this build.' });
      return;
    }
    await this.connect();
  }

  async stop(): Promise<void> {
    this.wanted = false;
    if (this.retryTimer) window.clearTimeout(this.retryTimer);
    await this.drop('Pad link is off', 'off');
  }

  /**
   * Asks the user to pick the pad. Needs a click (browsers only show this from a user gesture);
   * the main process answers the picker automatically with the first Pico it finds.
   */
  async pick(): Promise<boolean> {
    const serial = serialApi();
    if (!serial) return false;
    if (this.port) return true; // already connected
    try {
      // No filter here: the app's main process recognises the pad (by USB id or name) and picks it.
      const port = await serial.requestPort();
      this.wanted = true;
      await this.open(port);
      return this.port !== null || this.opening;
    } catch (err) {
      this.set({ status: 'searching', message: 'No pad found. Is it plugged in and running the TropDeck firmware?' });
      this.scheduleRetry();
      return false;
    }
  }

  private async connect(): Promise<void> {
    const serial = serialApi();
    if (!serial || this.port || this.opening) return;
    this.set({ status: 'searching', message: 'Looking for your pad…' });
    try {
      const ports = await serial.getPorts();
      const pads = ports.filter((p) => PAD_VENDOR_IDS.includes(p.getInfo().usbVendorId ?? -1));
      // Skip a port that already went silent on us (Windows may still list it after unplugging).
      const match =
        pads.find((p) => !this.deadPorts.has(p)) ?? pads[0] ?? (ports.length === 1 ? ports[0] : undefined);
      if (match) {
        await this.open(match);
        return;
      }
    } catch {
      /* fall through to retry */
    }
    this.set({ status: 'searching', message: 'Waiting for the pad. Plug it in with a data USB cable.' });
    this.scheduleRetry();
  }

  private scheduleRetry() {
    if (!this.wanted) return;
    if (this.retryTimer) window.clearTimeout(this.retryTimer);
    this.retryTimer = window.setTimeout(() => void this.connect(), PadLink.RETRY_MS);
  }

  /** True while a port.open() is in flight, so two attempts never race for the same port. */
  private opening = false;

  static RETRY_MS = 2500;
  static PING_MS = 1000;

  static SILENCE_MS = 3500;
  /**
   * On Windows an unplugged pad often leaves a port that just goes silent (no stream end, no failed
   * write), and comes back as a new port. Firmware v2 answers every PING with PONG, so silence means
   * the connection is dead. Only used after a PONG was seen, so older firmware can never loop.
   */
  private gotPong = false;
  private lastRx = 0;
  /** Once any PONG was seen, this pad speaks v2: a new connection that stays silent is dead too. */
  private expectPong = false;
  private deadPorts = new WeakSet<SerialPortLike>();

  private async open(port: SerialPortLike) {
    if (this.opening || this.port) return;
    this.opening = true;
    try {
      try {
        await port.open({ baudRate: 115200 });
      } catch (err) {
        if ((err as Error)?.name === 'InvalidStateError') {
          // "Already open": usually our own earlier attempt. Close it and try once more.
          await port.close().catch(() => undefined);
          try {
            await port.open({ baudRate: 115200 });
          } catch (err2) {
            this.busy(err2);
            return;
          }
        } else {
          this.busy(err);
          return;
        }
      }
      await port.setSignals?.({ dataTerminalReady: true }).catch(() => undefined);
      this.port = port;
      this.writer = port.writable?.getWriter() ?? null;
      this.lastLeds = '';
      // Open = connected. HELLO is not required: the Pico only says it once per session, so waiting
      // for it after a quick reconnect hangs. Unplugging is noticed by the read loop and failed writes.
      this.set({ status: 'connected', message: 'Pad connected', held: [] });
      this.write('PING');
      this.gotPong = false;
      this.lastRx = Date.now();
      padLog('Pad connected');
      this.pingTimer = window.setInterval(() => {
        if ((this.gotPong || this.expectPong) && Date.now() - this.lastRx > PadLink.SILENCE_MS) {
          this.deadPorts.add(port);
          void this.drop('Lost the pad. Reconnecting…');
          return;
        }
        this.write('PING');
      }, PadLink.PING_MS);
      void this.readLoop(port);
    } finally {
      this.opening = false;
    }
  }

  /** Another program really has the pad open (or Windows refused it): say so, with the reason. */
  private busy(err: unknown) {
    const why = err instanceof Error && err.message ? ` (${err.message})` : '';
    this.set({
      status: 'error',
      message:
        `The pad is busy${why}. Close other programs that use the Pico (Thonny, Mu, Arduino IDE, Cura, ` +
        'a code.circuitpython.org tab) or unplug and replug the pad, then it reconnects.'
    });
    this.scheduleRetry();
  }

  private async readLoop(port: SerialPortLike) {
    const decoder = new TextDecoder();
    const splitter = new LineSplitter();
    try {
      while (this.port === port && port.readable) {
        this.reader = port.readable.getReader();
        try {
          for (;;) {
            const { value, done } = await this.reader.read();
            if (done) break;
            if (value) {
              this.lastRx = Date.now();
              for (const line of splitter.push(decoder.decode(value, { stream: true }))) this.handle(line);
            }
          }
        } finally {
          this.reader.releaseLock();
          this.reader = null;
        }
      }
    } catch {
      /* unplugged or reset: handled below */
    }
    // The stream can also just end (no error) when the cable comes out: treat that as lost too.
    if (this.port === port) await this.drop('Lost the pad. Reconnecting…');
  }

  private handle(line: string) {
    if (line.trim() === 'PONG') {
      this.gotPong = true;
      this.expectPong = true;
      return;
    }
    const msg = parseLine(line);
    if (!msg) return;
    if (msg.kind === 'hello') {
      this.lastLeds = ''; // pad just (re)started listening: resend colours
      this.set({ status: 'connected', keys: msg.keys, message: `Pad connected · ${msg.keys} keys · firmware v${msg.fw}` });
      this.emitHello?.();
      return;
    }
    const held = new Set(this.state.held);
    if (msg.down) held.add(msg.key);
    else held.delete(msg.key);
    this.set({ held: [...held], lastKey: msg.down ? msg.key : this.state.lastKey });
    for (const l of this.keyListeners) l(msg.key, msg.down);
  }

  /** Called after the pad says hello, so the store can push the current colours. */
  emitHello: (() => void) | null = null;

  private write(line: string) {
    if (!this.writer) return;
    const port = this.port;
    this.writer.write(this.encoder.encode(`${line}\n`)).catch(() => {
      // A failed write means the pad is gone (unplugged, or replugged as a new port).
      if (port && this.port === port) void this.drop('Lost the pad. Reconnecting…');
    });
  }

  /** Sets every key's colour. Skips the write when nothing changed. */
  setLeds(colors: string[]) {
    const payload = colors.map(toHex).join('');
    if (payload === this.lastLeds || this.state.status !== 'connected') return;
    this.lastLeds = payload;
    this.write(`LEDS ${payload}`);
  }

  setBrightness(level: number) {
    this.write(`BRI ${Math.max(1, Math.min(31, Math.round(level)))}`);
  }

  private async drop(message: string, status: PadState['status'] = 'searching') {
    if (this.pingTimer) window.clearInterval(this.pingTimer);
    this.pingTimer = null;
    const port = this.port;
    this.port = null;
    try {
      await this.reader?.cancel();
    } catch {
      /* ignore */
    }
    try {
      this.writer?.releaseLock();
    } catch {
      /* ignore */
    }
    this.writer = null;
    await port?.close().catch(() => undefined);
    this.set({ status, message, held: [] });
    padLog(message);
    if (status !== 'off') this.scheduleRetry();
  }
}

/** Pad events go to TropDeck's Log (the Log button), so connection problems can be traced. */
function padLog(message: string) {
  void (globalThis as { tropdeck?: { logs?: { write: (l: string, s: string, m: string) => Promise<void> } } }).tropdeck?.logs
    ?.write('info', 'pad', message)
    .catch(() => undefined);
}

export const padLink = new PadLink();

/**
 * Maps a physical pad key to a slot on the current page. The pad's rows and columns
 * line up with the page's top-left corner; keys outside the page map to nothing.
 */
export function padKeyToSlot(
  key: number,
  pad: { rows: number; cols: number; rotation: number },
  page: { rows: number; cols: number }
): number | null {
  const pos = rotate(key, pad);
  if (!pos) return null;
  const [r, c] = pos;
  if (r >= page.rows || c >= page.cols) return null;
  return r * page.cols + c;
}

/** Inverse of padKeyToSlot, used to colour the pad's LEDs. */
export function slotToPadKey(
  slot: number,
  pad: { rows: number; cols: number; rotation: number },
  page: { rows: number; cols: number }
): number | null {
  for (let k = 0; k < pad.rows * pad.cols; k++) if (padKeyToSlot(k, pad, page) === slot) return k;
  return null;
}

function rotate(key: number, pad: { rows: number; cols: number; rotation: number }): [number, number] | null {
  if (key < 0 || key >= pad.rows * pad.cols) return null;
  const r = Math.floor(key / pad.cols);
  const c = key % pad.cols;
  const turn = ((Math.round(pad.rotation / 90) % 4) + 4) % 4;
  if (turn !== 0 && turn !== 2 && pad.rows !== pad.cols) return [r, c]; // only square pads turn 90°
  switch (turn) {
    case 1:
      return [c, pad.rows - 1 - r];
    case 2:
      return [pad.rows - 1 - r, pad.cols - 1 - c];
    case 3:
      return [pad.cols - 1 - c, r];
    default:
      return [r, c];
  }
}
