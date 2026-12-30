import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState
} from 'react';
import {
  AppData,
  DeckButton,
  DeckPage,
  HotkeyReport,
  ObsState,
  PadState,
  PressSource,
  Profile,
  SoundEntry
} from '@shared/types';
import { liveState } from '@shared/live';
import { padKeyToSlot, padLink } from '../hardware/padLink';
import { defaultData } from '@shared/defaults';
import { DataAction, activeProfile, reducer } from '@shared/reducer';
import { audioEngine, PlayingSound } from '../audio/AudioEngine';
import { RunState, macroExecutor } from '../actions/executor';

export interface Toast {
  id: number;
  tone: 'info' | 'success' | 'error';
  title: string;
  detail?: string;
}

export interface PanelState {
  settings: boolean;
  soundboard: boolean;
  profiles: boolean;
  logs: boolean;
}

interface Ctx {
  ready: boolean;
  data: AppData;
  dispatch: React.Dispatch<DataAction>;
  profile: Profile;
  page: DeckPage;
  pageId: string;
  setPageId: (id: string) => void;
  navigate: (target: string, pageId?: string) => void;
  obs: ObsState;
  reconnectObs: () => void;
  playing: PlayingSound[];
  running: RunState[];
  hotkeyReports: HotkeyReport[];
  toasts: Toast[];
  toast: (tone: Toast['tone'], title: string, detail?: string) => void;
  dismissToast: (id: number) => void;
  runButton: (button: DeckButton, opts?: { source?: PressSource; hold?: boolean }) => Promise<void>;
  pad: PadState;
  /** Slots on the visible page whose pad key is held down right now. */
  padPressed: number[];
  connectPad: () => Promise<boolean>;
  stopButton: (buttonId: string) => void;
  panels: PanelState;
  setPanel: (key: keyof PanelState, open: boolean) => void;
  settingsTab: string;
  openSettings: (tab?: string) => void;
  locked: boolean;
  setLocked: (locked: boolean) => void;
}

const AppContext = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}

const emptyObs: ObsState = {
  status: 'disconnected',
  message: 'Not connected',
  scenes: [],
  currentScene: null,
  inputs: [],
  sceneItems: {},
  streaming: false,
  recording: false,
  recordPaused: false,
  transitions: [],
  mutedInputs: []
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [data, dispatch] = useReducer(reducer, defaultData());
  const [ready, setReady] = useState(false);
  const [obs, setObs] = useState<ObsState>(emptyObs);
  const [playing, setPlaying] = useState<PlayingSound[]>([]);
  const [running, setRunning] = useState<RunState[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [hotkeyReports, setHotkeyReports] = useState<HotkeyReport[]>([]);
  const [pad, setPad] = useState<PadState>(padLink.getState());
  const [helloTick, setHelloTick] = useState(0);
  const [settingsTab, setSettingsTab] = useState('general');
  const [pageId, setPageIdRaw] = useState<string>('');
  const [panels, setPanels] = useState<PanelState>({
    settings: false,
    soundboard: false,
    profiles: false,
    logs: false
  });

  const history = useRef<string[]>([]);
  const dataRef = useRef(data);
  dataRef.current = data;
  const pageRef = useRef<DeckPage | null>(null);
  const toastId = useRef(0);

  const toast = useCallback((tone: Toast['tone'], title: string, detail?: string) => {
    const id = ++toastId.current;
    setToasts((list) => [...list.slice(-4), { id, tone, title, detail }]);
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), tone === 'error' ? 9000 : 4000);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((list) => list.filter((t) => t.id !== id));
  }, []);

  // ---- initial load --------------------------------------------------------
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const loaded = await window.tropdeck.data.load();
      if (cancelled) return;
      dispatch({ kind: 'replaceAll', data: loaded });
      const profile = activeProfile(loaded);
      const wanted = loaded.settings.ui.lastPageId;
      setPageIdRaw(profile.pages.some((p) => p.id === wanted) ? wanted! : profile.pages[0].id);
      setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // ---- persistence (debounced) --------------------------------------------
  useEffect(() => {
    if (!ready) return;
    const handle = window.setTimeout(() => {
      void window.tropdeck.data.save(data).then((res) => {
        if (!res.ok) toast('error', 'Settings could not be saved', res.error);
      });
    }, 350);
    return () => window.clearTimeout(handle);
  }, [data, ready, toast]);

  // ---- subscriptions -------------------------------------------------------
  useEffect(() => audioEngine.subscribe(setPlaying), []);
  useEffect(() => macroExecutor.subscribe(setRunning), []);

  useEffect(() => {
    void window.tropdeck.obs.state().then(setObs);
    return window.tropdeck.obs.onState(setObs);
  }, []);

  useEffect(() => {
    audioEngine.setDevice(data.settings.audio.outputDeviceId);
    audioEngine.setMaxSimultaneous(data.settings.audio.maxSimultaneous);
  }, [data.settings.audio.outputDeviceId, data.settings.audio.maxSimultaneous]);

  const profile = useMemo(() => activeProfile(data), [data]);

  // Keep the visible page valid when profiles or pages change.
  useEffect(() => {
    if (!ready) return;
    if (!profile.pages.some((p) => p.id === pageId)) {
      setPageIdRaw(profile.pages[0].id);
      history.current = [];
    }
  }, [profile, pageId, ready]);

  const page = profile.pages.find((p) => p.id === pageId) ?? profile.pages[0];
  pageRef.current = page;

  const setPageId = useCallback(
    (id: string) => {
      setPageIdRaw((current) => {
        if (current && current !== id) history.current.push(current);
        return id;
      });
    },
    []
  );

  const navigate = useCallback(
    (target: string, targetPageId?: string) => {
      const pages = dataRef.current.profiles.find((p) => p.id === dataRef.current.activeProfileId)?.pages ?? [];
      setPageIdRaw((current) => {
        const index = pages.findIndex((p) => p.id === current);
        let next = current;
        if (target === 'page' && targetPageId && pages.some((p) => p.id === targetPageId)) {
          next = targetPageId;
        } else if (target === 'next') next = pages[Math.min(index + 1, pages.length - 1)]?.id ?? current;
        else if (target === 'prev') next = pages[Math.max(index - 1, 0)]?.id ?? current;
        else if (target === 'home') next = pages[0]?.id ?? current;
        else if (target === 'back') {
          const previous = history.current.pop();
          return previous && pages.some((p) => p.id === previous) ? previous : pages[0]?.id ?? current;
        }
        if (next !== current) history.current.push(current);
        return next;
      });
    },
    []
  );

  // Remember the last page in settings so a restart lands where the user left off.
  useEffect(() => {
    if (!ready || !pageId || data.settings.ui.lastPageId === pageId) return;
    const handle = window.setTimeout(() => {
      dispatch({
        kind: 'setSettings',
        settings: { ...dataRef.current.settings, ui: { ...dataRef.current.settings.ui, lastPageId: pageId } }
      });
    }, 800);
    return () => window.clearTimeout(handle);
  }, [pageId, ready, data.settings.ui.lastPageId]);

  // ---- run a button --------------------------------------------------------
  const wakeRef = useRef<() => void>(() => undefined);
  // Counters change mid-macro (e.g. +1 then write), faster than React re-renders, so keep a live copy.
  const countersRef = useRef<Record<string, number>>(data.counters ?? {});
  useEffect(() => {
    countersRef.current = data.counters ?? {};
  }, [data.counters]);
  const runButton = useCallback(
    async (button: DeckButton, opts: { source?: PressSource; hold?: boolean } = {}) => {
      wakeRef.current();
      const hold = Boolean(opts.hold);
      if (button.requireConfirm) {
        const okToRun = await window.tropdeck.dialog.confirm({
          title: 'Run this button?',
          message: `Run "${button.name}"?`,
          detail: button.description || undefined
        });
        if (!okToRun) return;
      }
      dispatch({ kind: 'recordUse', buttonId: button.id, source: opts.source ?? 'screen', hold });
      const target = hold ? { ...button, actions: button.holdActions } : button;
      const report = await macroExecutor.run(target, {
        sounds: dataRef.current.sounds,
        settings: dataRef.current.settings,
        navigate,
        getCounter: (name) => countersRef.current[name] ?? 0,
        setCounter: (name, value) => {
          countersRef.current = { ...countersRef.current, [name]: value };
          dispatch({ kind: 'setCounter', name, value });
        }
      });
      if (report.cancelled) toast('info', `Stopped "${button.name}"`);
      else if (!report.ok) toast('error', `"${button.name}" had a problem`, report.errors.join('\n'));
    },
    [navigate, toast]
  );

  const stopButton = useCallback((buttonId: string) => macroExecutor.stop(buttonId), []);

  // ---- global hotkeys ------------------------------------------------------
  useEffect(() => {
    if (!ready) return;
    let cancelled = false;
    void window.tropdeck.hotkeys.apply(profile).then((reports) => {
      if (cancelled) return;
      setHotkeyReports(reports);
      const failed = reports.filter((r) => !r.ok);
      if (failed.length > 0) {
        toast(
          'error',
          failed.length === 1 ? 'A global shortcut could not be registered' : `${failed.length} global shortcuts could not be registered`,
          failed.map((f) => `${f.accelerator}: ${f.reason}`).join('\n')
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [profile, ready, toast]);

  useEffect(() => {
    return window.tropdeck.hotkeys.onTrigger((buttonId) => {
      for (const p of dataRef.current.profiles) {
        for (const pg of p.pages) {
          const button = pg.slots.find((s) => s?.id === buttonId);
          if (button) {
            void runButton(button, { source: 'hotkey' });
            return;
          }
        }
      }
    });
  }, [runButton]);

  // ---- settings that the main process needs to know about ------------------
  useEffect(() => {
    if (!ready) return;
    void window.tropdeck.app.applySettings(data.settings);
  }, [data.settings, ready]);

  useEffect(() => {
    if (!ready) return;
    void window.tropdeck.app.setTrayProfile(profile.name);
  }, [profile.name, ready]);

  // ---- the physical pad -----------------------------------------------------
  const runRef = useRef(runButton);
  runRef.current = runButton;

  useEffect(() => padLink.subscribe(setPad), []);

  useEffect(() => {
    padLink.emitHello = () => setHelloTick((t) => t + 1);
    return () => {
      padLink.emitHello = null;
    };
  }, []);

  useEffect(() => {
    if (!ready) return;
    if (data.settings.hardware.enabled) void padLink.start();
    else void padLink.stop();
  }, [ready, data.settings.hardware.enabled]);

  // Tap runs on key-down for instant feel; a button with hold steps waits to see which it is.
  useEffect(() => {
    const pending = new Map<number, { button: DeckButton; timer: number | null; fired: boolean }>();
    const off = padLink.onKey((key, down) => {
      const hw = dataRef.current.settings.hardware;
      const pg = pageRef.current;
      if (down) {
        wakeRef.current();
        if (!pg) return;
        const slot = padKeyToSlot(key, hw, pg);
        const button = slot === null ? null : pg.slots[slot];
        if (!button) return;
        const hasHold = button.holdActions.some((a) => a.enabled);
        if (!hasHold) {
          void runRef.current(button, { source: 'pad' });
          return;
        }
        const entry = { button, timer: null as number | null, fired: false };
        entry.timer = window.setTimeout(() => {
          entry.fired = true;
          void runRef.current(button, { source: 'pad', hold: true });
        }, button.holdMs);
        pending.set(key, entry);
      } else {
        const entry = pending.get(key);
        if (!entry) return;
        pending.delete(key);
        if (entry.timer) window.clearTimeout(entry.timer);
        if (!entry.fired) void runRef.current(entry.button, { source: 'pad' });
      }
    });
    return () => {
      off();
      for (const e of pending.values()) if (e.timer) window.clearTimeout(e.timer);
    };
  }, []);


  // Pad LEDs follow the visible page: each key takes its button's colour, OBS-aware
  // buttons glow full when their state is on and dim when it is off, running ones flash white.
  const hw = data.settings.hardware;
  useEffect(() => {
    if (pad.status !== 'connected' || !hw.syncLeds || !page) return;
    const count = pad.keys || hw.rows * hw.cols;
    const colors: string[] = [];
    for (let k = 0; k < count; k++) {
      const slot = padKeyToSlot(k, hw, page);
      const button = slot === null ? null : page.slots[slot];
      if (!button) colors.push('#000000');
      else if (!button.enabled) colors.push(scale(button.bgColor, 0.12));
      else if (running.some((r) => r.buttonId === button.id)) colors.push('#ffffff');
      else {
        const live = liveState(button, obs);
        colors.push(live && !live.on ? scale(button.bgColor, 0.22) : button.bgColor);
      }
    }
    padLink.setLeds(colors);
  }, [pad.status, pad.keys, hw, page, running, obs, helloTick]);

  // Idle dimming: after a while without a press the keys drop to the lowest brightness,
  // and the next press (on the pad or on screen) brings them straight back. Never while live/recording.
  const [padIdle, setPadIdle] = useState(false);
  const lastPressAt = useRef(Date.now());
  const wakePad = useCallback(() => {
    lastPressAt.current = Date.now();
    setPadIdle(false);
  }, []);
  wakeRef.current = wakePad;
  useEffect(() => {
    const minutes = hw.idleDimMinutes;
    if (!minutes || obs.streaming || obs.recording) {
      setPadIdle(false);
      return;
    }
    const tick = () => setPadIdle(Date.now() - lastPressAt.current >= minutes * 60_000);
    tick();
    const id = window.setInterval(tick, 5_000);
    return () => window.clearInterval(id);
  }, [hw.idleDimMinutes, obs.streaming, obs.recording]);
  useEffect(() => {
    if (pad.status === 'connected') padLink.setBrightness(padIdle ? 1 : hw.brightness);
  }, [pad.status, hw.brightness, padIdle, helloTick]);

  const padPressed = useMemo(() => {
    if (!hw.mirrorPresses || !page) return [];
    return pad.held.map((k) => padKeyToSlot(k, hw, page)).filter((s): s is number => s !== null);
  }, [pad.held, hw, page]);

  const connectPad = useCallback(async () => {
    const ok = await padLink.pick();
    if (!ok) toast('error', 'No pad found', 'Plug the pad in with a data USB cable and check that the TropDeck firmware is on it.');
    return ok;
  }, [toast]);

  const reconnectObs = useCallback(() => {
    void window.tropdeck.obs.connect(dataRef.current.settings.obs);
  }, []);

  // ---- tray commands -------------------------------------------------------
  useEffect(() => {
    return window.tropdeck.app.onTrayCommand((command) => {
      if (command === 'stopAllSounds') audioEngine.stopAll();
      if (command === 'stopMacro') macroExecutor.stopAll();
      if (command === 'reconnectObs') reconnectObs();
      if (command === 'openSettings') setPanels((p) => ({ ...p, settings: true }));
      if (command === 'openSoundboard') setPanels((p) => ({ ...p, soundboard: true }));
    });
  }, [reconnectObs]);

  const setPanel = useCallback((key: keyof PanelState, open: boolean) => {
    setPanels((p) => ({ ...p, [key]: open }));
  }, []);

  const openSettings = useCallback((tab = 'general') => {
    setSettingsTab(tab);
    setPanels((p) => ({ ...p, settings: true }));
  }, []);

  const setLocked = useCallback((locked: boolean) => {
    dispatch({
      kind: 'setSettings',
      settings: { ...dataRef.current.settings, ui: { ...dataRef.current.settings.ui, locked } }
    });
  }, []);

  const value: Ctx = {
    ready,
    data,
    dispatch,
    profile,
    page,
    pageId: page?.id ?? '',
    setPageId,
    navigate,
    obs,
    reconnectObs,
    playing,
    running,
    hotkeyReports,
    toasts,
    toast,
    dismissToast,
    runButton,
    stopButton,
    pad,
    padPressed,
    connectPad,
    panels,
    setPanel,
    settingsTab,
    openSettings,
    locked: data.settings.ui.locked,
    setLocked
  };

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

function scale(hex: string, factor: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!m) return '#000000';
  const v = parseInt(m[1], 16);
  const ch = (shift: number) => Math.round(((v >> shift) & 255) * factor).toString(16).padStart(2, '0');
  return `#${ch(16)}${ch(8)}${ch(0)}`;
}

export function useSounds(): SoundEntry[] {
  return useApp().data.sounds;
}
