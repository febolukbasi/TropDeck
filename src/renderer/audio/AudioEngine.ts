export interface PlayOptions {
  volume: number;
  loop: boolean;
  stopAfterMs: number;
  stopOthers: boolean;
  waitForEnd: boolean;
  label: string;
}

export interface PlayingSound {
  id: string;
  label: string;
  path: string;
  startedAt: number;
  paused: boolean;
}

type Listener = (playing: PlayingSound[]) => void;

interface Entry {
  id: string;
  el: HTMLAudioElement;
  timer: number | null;
  info: PlayingSound;
}

let counter = 0;

/**
 * Wraps HTMLAudioElement so the rest of the app never touches DOM audio directly.
 * Local files are served through the tropdeck:// protocol registered in the main process.
 */
export class AudioEngine {
  private entries = new Map<string, Entry>();
  private listeners = new Set<Listener>();
  private deviceId = 'default';
  private maxSimultaneous = 8;

  setDevice(deviceId: string) {
    this.deviceId = deviceId || 'default';
  }

  setMaxSimultaneous(max: number) {
    this.maxSimultaneous = Math.max(1, Math.min(32, Math.round(max) || 8));
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.list());
    return () => this.listeners.delete(listener);
  }

  list(): PlayingSound[] {
    return [...this.entries.values()].map((e) => e.info);
  }

  private emit() {
    const snapshot = this.list();
    for (const l of this.listeners) l(snapshot);
  }

  /** Resolves when playback starts, or when the sound ends if waitForEnd is set. */
  async play(path: string, options: PlayOptions): Promise<string> {
    if (!path) throw new Error('This action has no sound selected.');
    const exists = await window.tropdeck.system.fileExists(path);
    if (!exists) throw new Error(`This sound file could not be found:\n${path}`);

    if (options.stopOthers) this.stopAll();
    while (this.entries.size >= this.maxSimultaneous) {
      const oldest = [...this.entries.values()].sort(
        (a, b) => a.info.startedAt - b.info.startedAt
      )[0];
      if (!oldest) break;
      this.stop(oldest.id);
    }

    const id = `snd_${++counter}`;
    const el = new Audio(window.tropdeck.system.mediaUrl(path));
    el.volume = Math.min(1, Math.max(0, options.volume));
    el.loop = options.loop;
    el.preload = 'auto';

    const withSink = el as HTMLAudioElement & { setSinkId?: (id: string) => Promise<void> };
    if (this.deviceId && this.deviceId !== 'default' && typeof withSink.setSinkId === 'function') {
      await withSink.setSinkId(this.deviceId).catch(() => {
        /* fall back to the system default output */
      });
    }

    const entry: Entry = {
      id,
      el,
      timer: null,
      info: { id, label: options.label || path, path, startedAt: Date.now(), paused: false }
    };
    this.entries.set(id, entry);
    this.emit();

    const cleanup = () => {
      if (entry.timer !== null) window.clearTimeout(entry.timer);
      this.entries.delete(id);
      this.emit();
    };

    const ended = new Promise<void>((resolve) => {
      el.addEventListener('ended', () => {
        cleanup();
        resolve();
      });
      el.addEventListener('error', () => {
        cleanup();
        resolve();
      });
    });

    try {
      await el.play();
    } catch (err) {
      cleanup();
      const message = err instanceof Error ? err.message : String(err);
      throw new Error(`This sound could not be played (${message}). The format may be unsupported.`);
    }

    if (options.stopAfterMs > 0) {
      entry.timer = window.setTimeout(() => this.stop(id), options.stopAfterMs);
    }

    if (options.waitForEnd && !options.loop) await ended;
    return id;
  }

  /** Fire-and-forget preview used by the soundboard. */
  async preview(path: string, volume: number, label: string): Promise<string> {
    return this.play(path, {
      volume,
      loop: false,
      stopAfterMs: 0,
      stopOthers: false,
      waitForEnd: false,
      label
    });
  }

  stop(id: string) {
    const entry = this.entries.get(id);
    if (!entry) return;
    if (entry.timer !== null) window.clearTimeout(entry.timer);
    entry.el.pause();
    entry.el.src = '';
    this.entries.delete(id);
    this.emit();
  }

  stopAll() {
    for (const id of [...this.entries.keys()]) this.stop(id);
  }

  togglePause(id: string) {
    const entry = this.entries.get(id);
    if (!entry) return;
    if (entry.el.paused) {
      void entry.el.play().catch(() => undefined);
      entry.info.paused = false;
    } else {
      entry.el.pause();
      entry.info.paused = true;
    }
    this.emit();
  }

  setVolume(id: string, volume: number) {
    const entry = this.entries.get(id);
    if (entry) entry.el.volume = Math.min(1, Math.max(0, volume));
  }

  async listOutputDevices(): Promise<{ id: string; label: string }[]> {
    if (!navigator.mediaDevices?.enumerateDevices) return [];
    let devices = await navigator.mediaDevices.enumerateDevices();
    if (devices.some((d) => d.kind === 'audiooutput' && !d.label)) {
      // Labels stay empty until the page has been granted audio access once.
      await navigator.mediaDevices
        .getUserMedia({ audio: true })
        .then((stream) => stream.getTracks().forEach((t) => t.stop()))
        .catch(() => undefined);
      devices = await navigator.mediaDevices.enumerateDevices();
    }
    return devices
      .filter((d) => d.kind === 'audiooutput')
      .map((d) => ({ id: d.deviceId, label: d.label || 'Output device' }));
  }

  destroy() {
    this.stopAll();
    this.listeners.clear();
  }
}

export const audioEngine = new AudioEngine();
