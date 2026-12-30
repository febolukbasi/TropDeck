import React, { useState } from 'react';
import { ActionConfigMap, ActionType, DeckAction, DeckPage } from '@shared/types';
import { ACTION_ICONS, ACTION_LABELS, createAction } from '@shared/defaults';
import { MAX_DELAY_MS } from '@shared/validate';
import { useApp } from '../state/store';
import { describeAction } from '../actions/registry';
import { audioEngine } from '../audio/AudioEngine';
import { Btn, Field, Toggle } from './ui';
import HotkeyInput from './HotkeyInput';
import { useBrowsers, withSaved } from '../hooks/useBrowsers';
import { APPS_FOLDER, appIdOf } from '@shared/apps';

const ORDER: ActionType[] = ['sound', 'obs', 'media', 'counter', 'system', 'hotkey', 'launch', 'url', 'clipboard', 'delay', 'navigate'];

export default function ActionEditor({
  actions,
  onChange,
  pages
}: {
  actions: DeckAction[];
  onChange: (actions: DeckAction[]) => void;
  pages: DeckPage[];
}) {
  const { data } = useApp();
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const update = (id: string, patch: Partial<DeckAction>) =>
    onChange(actions.map((a) => (a.id === id ? ({ ...a, ...patch } as DeckAction) : a)));

  const move = (index: number, delta: number) => {
    const next = [...actions];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    onChange(next);
  };

  return (
    <div className="actions">
      <ol className="actions__list">
        {actions.map((action, index) => (
          <li key={action.id} className={`actionrow${action.enabled ? '' : ' is-off'}`}>
            <div className="actionrow__head">
              <span className="actionrow__index">{index + 1}</span>
              <span className="actionrow__icon" aria-hidden="true">
                {ACTION_ICONS[action.type]}
              </span>
              <button
                className="actionrow__title"
                onClick={() => setOpenId(openId === action.id ? null : action.id)}
                aria-expanded={openId === action.id}
              >
                {describeAction(action, data.sounds)}
              </button>
              <div className="actionrow__tools">
                <button onClick={() => move(index, -1)} title="Move up" disabled={index === 0}>
                  ↑
                </button>
                <button onClick={() => move(index, 1)} title="Move down" disabled={index === actions.length - 1}>
                  ↓
                </button>
                <button
                  onClick={() => update(action.id, { enabled: !action.enabled })}
                  title={action.enabled ? 'Turn this step off' : 'Turn this step on'}
                >
                  {action.enabled ? '◉' : '○'}
                </button>
                <button
                  className="is-danger"
                  onClick={() => onChange(actions.filter((a) => a.id !== action.id))}
                  title="Remove step"
                >
                  ✕
                </button>
              </div>
            </div>

            {openId === action.id && (
              <div className="actionrow__body">
                <ActionConfigForm
                  action={action}
                  pages={pages}
                  onChange={(config) => update(action.id, { config } as Partial<DeckAction>)}
                />
                <div className="row">
                  <Field label="Wait before (ms)">
                    <input
                      type="number"
                      min={0}
                      max={MAX_DELAY_MS}
                      value={action.delayBeforeMs}
                      onChange={(e) => update(action.id, { delayBeforeMs: clampMs(e.target.value) })}
                    />
                  </Field>
                  <Field label="Wait after (ms)">
                    <input
                      type="number"
                      min={0}
                      max={MAX_DELAY_MS}
                      value={action.delayAfterMs}
                      onChange={(e) => update(action.id, { delayAfterMs: clampMs(e.target.value) })}
                    />
                  </Field>
                </div>
                <Toggle
                  checked={action.continueOnError}
                  onChange={(v) => update(action.id, { continueOnError: v })}
                  label="Keep going if this step fails"
                  hint="Overrides the button's stop-on-error setting for this step only."
                />
              </div>
            )}
          </li>
        ))}
      </ol>

      {actions.length === 0 && <p className="muted">No steps yet. Add the first one below.</p>}

      {adding ? (
        <div className="actions__picker">
          {ORDER.map((type) => (
            <button
              key={type}
              onClick={() => {
                const action = createAction(type);
                onChange([...actions, action]);
                setOpenId(action.id);
                setAdding(false);
              }}
            >
              <span aria-hidden="true">{ACTION_ICONS[type]}</span>
              {ACTION_LABELS[type]}
            </button>
          ))}
          <button className="is-quiet" onClick={() => setAdding(false)}>
            Cancel
          </button>
        </div>
      ) : (
        <Btn variant="primary" onClick={() => setAdding(true)}>
          Add step
        </Btn>
      )}
    </div>
  );
}

function clampMs(raw: string): number {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.min(Math.round(n), MAX_DELAY_MS);
}

function ActionConfigForm({
  action,
  onChange,
  pages
}: {
  action: DeckAction;
  onChange: (config: DeckAction['config']) => void;
  pages: DeckPage[];
}) {
  const { data, obs, dispatch, toast } = useApp();
  const set = (patch: Record<string, unknown>) => onChange({ ...(action.config as object), ...patch } as DeckAction['config']);

  switch (action.type) {
    case 'sound': {
      const cfg = action.config as ActionConfigMap['sound'];
      const sound = data.sounds.find((s) => s.id === cfg.soundId);
      return (
        <>
          <Field label="Sound" hint="Sounds come from the sound library. Add files there first.">
            <div className="row row--tight">
              <select value={cfg.soundId ?? ''} onChange={(e) => set({ soundId: e.target.value || null })}>
                <option value="">— pick a sound —</option>
                {data.sounds.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
              <Btn
                onClick={async () => {
                  const files = await window.tropdeck.dialog.pickAudio();
                  if (files.length === 0) return;
                  const entries = files.map((path) => ({
                    id: `snd_${Math.random().toString(36).slice(2, 9)}`,
                    name: path.split(/[\\/]/).pop() ?? 'Sound',
                    path,
                    volume: data.settings.audio.defaultVolume,
                    addedAt: Date.now(),
                    tags: []
                  }));
                  dispatch({ kind: 'addSounds', sounds: entries });
                  set({ soundId: entries[0].id });
                }}
              >
                Add file…
              </Btn>
              <Btn
                disabled={!sound}
                onClick={() =>
                  sound &&
                  audioEngine
                    .preview(sound.path, cfg.volume, sound.name)
                    .catch((err) => toast('error', 'Sound could not be played', String(err.message ?? err)))
                }
              >
                Preview
              </Btn>
            </div>
          </Field>
          <div className="row">
            <Field label={`Volume — ${Math.round(cfg.volume * 100)}%`}>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={cfg.volume}
                onChange={(e) => set({ volume: Number(e.target.value) })}
              />
            </Field>
            <Field label="Stop after (ms)" hint="0 keeps playing to the end.">
              <input
                type="number"
                min={0}
                value={cfg.stopAfterMs}
                onChange={(e) => set({ stopAfterMs: clampMs(e.target.value) })}
              />
            </Field>
          </div>
          <Toggle checked={cfg.loop} onChange={(v) => set({ loop: v })} label="Loop until stopped" />
          <Toggle checked={cfg.stopOthers} onChange={(v) => set({ stopOthers: v })} label="Stop other sounds first" />
          <Toggle
            checked={cfg.waitForEnd}
            onChange={(v) => set({ waitForEnd: v })}
            label="Wait for the sound to finish before the next step"
          />
        </>
      );
    }

    case 'obs': {
      const cfg = action.config as ActionConfigMap['obs'];
      const needsScene = ['setScene', 'setSourceVisible', 'toggleSourceVisible'].includes(cfg.command);
      const needsSource = ['setSourceVisible', 'toggleSourceVisible'].includes(cfg.command);
      const needsInput = [
        'setInputMute',
        'toggleInputMute',
        'setInputVolume',
        'restartMedia',
        'playPauseMedia',
        'stopMedia'
      ].includes(cfg.command);
      const sceneSources = obs.sceneItems[cfg.sceneName ?? ''] ?? [];

      return (
        <>
          {obs.status !== 'connected' && (
            <p className="notice">
              OBS is not connected, so the lists below are empty. You can still type names by hand and they will
              be used once OBS connects.
            </p>
          )}
          <Field label="What should OBS do?">
            <select value={cfg.command} onChange={(e) => set({ command: e.target.value })}>
              <optgroup label="Scenes">
                <option value="setScene">Switch to scene</option>
                <option value="triggerTransition">Transition (studio mode)</option>
                <option value="setStudioMode">Turn studio mode on or off</option>
              </optgroup>
              <optgroup label="Stream & recording">
                <option value="startStream">Start streaming</option>
                <option value="stopStream">Stop streaming</option>
                <option value="toggleStream">Start or stop streaming</option>
                <option value="startRecord">Start recording</option>
                <option value="stopRecord">Stop recording</option>
                <option value="toggleRecord">Start or stop recording</option>
                <option value="pauseRecord">Pause recording</option>
                <option value="resumeRecord">Resume recording</option>
              </optgroup>
              <optgroup label="Sources">
                <option value="toggleSourceVisible">Show or hide a source (toggle)</option>
                <option value="setSourceVisible">Set a source visible or hidden</option>
              </optgroup>
              <optgroup label="Audio">
                <option value="toggleInputMute">Toggle mute</option>
                <option value="setInputMute">Mute or unmute</option>
                <option value="setInputVolume">Set volume</option>
              </optgroup>
              <optgroup label="Clips & camera">
                <option value="saveReplay">Clip that! (save replay buffer)</option>
                <option value="toggleReplayBuffer">Start or stop the replay buffer</option>
                <option value="toggleVirtualCam">Start or stop the virtual camera</option>
              </optgroup>
              <optgroup label="Media">
                <option value="restartMedia">Restart media source</option>
                <option value="playPauseMedia">Play or pause media source</option>
                <option value="stopMedia">Stop media source</option>
              </optgroup>
            </select>
          </Field>

          {needsScene && (
            <Field label="Scene" hint={needsSource ? 'Leave empty to use the scene that is live right now.' : undefined}>
              <input
                list="obs-scenes"
                value={cfg.sceneName ?? ''}
                placeholder="Scene name"
                onChange={(e) => set({ sceneName: e.target.value })}
              />
            </Field>
          )}

          {needsSource && (
            <Field label="Source">
              <input
                list="obs-sources"
                value={cfg.sourceName ?? ''}
                placeholder="Source name"
                onChange={(e) => set({ sourceName: e.target.value })}
              />
              <datalist id="obs-sources">
                {(sceneSources.length ? sceneSources : Object.values(obs.sceneItems).flat()).map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            </Field>
          )}

          {cfg.command === 'setSourceVisible' && (
            <Toggle checked={cfg.visible ?? true} onChange={(v) => set({ visible: v })} label="Make the source visible" />
          )}

          {needsInput && (
            <Field label="Audio or media source">
              <input
                list="obs-inputs"
                value={cfg.inputName ?? ''}
                placeholder="For example: Mic/Aux"
                onChange={(e) => set({ inputName: e.target.value })}
              />
            </Field>
          )}

          {cfg.command === 'setInputMute' && (
            <Toggle checked={cfg.muted ?? true} onChange={(v) => set({ muted: v })} label="Mute (off = unmute)" />
          )}

          {cfg.command === 'setInputVolume' && (
            <Field label={`Volume — ${cfg.volumeDb ?? 0} dB`}>
              <input
                type="range"
                min={-60}
                max={26}
                step={1}
                value={cfg.volumeDb ?? 0}
                onChange={(e) => set({ volumeDb: Number(e.target.value) })}
              />
            </Field>
          )}

          {cfg.command === 'setStudioMode' && (
            <Toggle checked={cfg.enabled ?? true} onChange={(v) => set({ enabled: v })} label="Turn studio mode on" />
          )}

          {cfg.command === 'triggerTransition' && (
            <Field label="Transition" hint="Leave empty to use the transition OBS already has selected.">
              <input
                list="obs-transitions"
                value={cfg.transitionName ?? ''}
                onChange={(e) => set({ transitionName: e.target.value })}
              />
              <datalist id="obs-transitions">
                {obs.transitions.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </Field>
          )}

          <datalist id="obs-scenes">
            {obs.scenes.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
          <datalist id="obs-inputs">
            {obs.inputs.map((i) => (
              <option key={i.name} value={i.name} />
            ))}
          </datalist>
        </>
      );
    }

    case 'hotkey': {
      const cfg = action.config as ActionConfigMap['hotkey'];
      return (
        <>
          <Field label="Keys to press" hint="Sent to whichever window is in front when the button runs.">
            <HotkeyInput value={cfg.combo} onChange={(combo) => set({ combo })} />
          </Field>
          <div className="row">
            <Field label="Repeat">
              <input
                type="number"
                min={1}
                max={50}
                value={cfg.repeat}
                onChange={(e) => set({ repeat: Math.min(50, Math.max(1, Number(e.target.value) || 1)) })}
              />
            </Field>
          </div>
          <Toggle
            checked={cfg.blurFirst}
            onChange={(v) => set({ blurFirst: v })}
            label="Give focus back to the previous window first"
            hint="Keep this on, otherwise the keys land in TropDeck itself."
          />
        </>
      );
    }

    case 'launch': {
      const cfg = action.config as ActionConfigMap['launch'];
      const isApp = appIdOf(cfg.target) !== null;
      return (
        <>
          <Field
            label="Program, file or folder"
            hint="Microsoft Store apps (like Claude, WhatsApp or Spotify from the Store) have no .exe to browse to: use “Pick an app”."
          >
            <div className="row row--tight">
              <input
                value={isApp && cfg.appName ? `${cfg.appName} (Start menu app)` : cfg.target}
                placeholder="C:\\Games\\game.exe"
                readOnly={isApp && Boolean(cfg.appName)}
                onChange={(e) => set({ target: e.target.value, appName: '' })}
              />
              <AppPickerButton onPick={(app) => set({ target: `${APPS_FOLDER}${app.appId}`, appName: app.name, args: '', kind: 'auto' })} />
              <Btn
                onClick={async () => {
                  const file = await window.tropdeck.dialog.pickFile();
                  if (file) set({ target: file, appName: '' });
                }}
              >
                Browse…
              </Btn>
              <Btn
                onClick={async () => {
                  const folder = await window.tropdeck.dialog.pickFolder();
                  if (folder) set({ target: folder, appName: '' });
                }}
              >
                Folder…
              </Btn>
            </div>
          </Field>
          {isApp ? null : (
          <>
          <Field label="Arguments" hint="Optional. Quoted groups stay together.">
            <input value={cfg.args} onChange={(e) => set({ args: e.target.value })} />
          </Field>
          <Field label="How to open it">
            <select value={cfg.kind} onChange={(e) => set({ kind: e.target.value })}>
              <option value="auto">Decide automatically</option>
              <option value="shell">Open with the default program</option>
              <option value="process">Start it as a program</option>
            </select>
          </Field>
          </>
          )}
        </>
      );
    }

    case 'url': {
      const cfg = action.config as ActionConfigMap['url'];
      const valid = /^(https?|mailto|obs|steam|discord|spotify|ms-settings):/i.test(cfg.url.trim());
      return (
        <>
          <Field
            label="Address"
            hint={valid ? undefined : 'Use a full address, for example https://twitch.tv/yourname'}
          >
            <input value={cfg.url} onChange={(e) => set({ url: e.target.value })} className={valid ? '' : 'is-invalid'} />
          </Field>
          {/^https?:/i.test(cfg.url.trim()) && (
            <ButtonBrowserPicker value={cfg.browser ?? ''} onChange={(browser) => set({ browser })} />
          )}
        </>
      );
    }

    case 'system': {
      const cfg = action.config as ActionConfigMap['system'];
      return (
        <Field label="What should it do?">
          <select value={cfg.command} onChange={(e) => set({ command: e.target.value })}>
            <option value="screenshot">Take a screenshot (snip a part of the screen)</option>
            <option value="showDesktop">Show the desktop (press again to bring windows back)</option>
            <option value="lockPc">Lock the PC</option>
            <option value="taskManager">Open Task Manager</option>
            <option value="calculator">Open the calculator</option>
            <option value="explorer">Open File Explorer</option>
            <option value="settings">Open Windows settings</option>
          </select>
        </Field>
      );
    }

    case 'counter': {
      const cfg = action.config as ActionConfigMap['counter'];
      const current = data.counters?.[cfg.name] ?? 0;
      return (
        <>
          <Field label="Counter name" hint={`Right now: ${current}. Buttons with the same name share one counter (e.g. a +1 and a −1 button).`}>
            <input value={cfg.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} />
          </Field>
          <div className="row">
            <Field label="On press">
              <select value={cfg.op} onChange={(e) => set({ op: e.target.value, amount: e.target.value === 'set' ? 0 : Math.max(1, cfg.amount) })}>
                <option value="add">Add</option>
                <option value="subtract">Subtract</option>
                <option value="reset">Reset to 0</option>
                <option value="set">Set to</option>
              </select>
            </Field>
            {cfg.op !== 'reset' && (
              <Field label={cfg.op === 'set' ? 'Value' : 'Amount'}>
                <input
                  type="number"
                  value={cfg.amount}
                  min={cfg.op === 'set' ? undefined : 1}
                  onChange={(e) => set({ amount: Math.round(Number(e.target.value) || 0) })}
                />
              </Field>
            )}
          </div>
          <Field label="Show it on stream (optional)" hint="Saves the text to a .txt file. In OBS: add a Text source, tick “Read from file” and pick this file.">
            <div className="row row--tight">
              <input value={cfg.filePath} readOnly placeholder="No file: just count" />
              <Btn
                onClick={async () => {
                  const path = await window.tropdeck.dialog.pickTextFile();
                  if (path) set({ filePath: path });
                }}
              >
                Choose file…
              </Btn>
              {cfg.filePath && (
                <Btn variant="quiet" onClick={() => set({ filePath: '' })}>
                  Remove
                </Btn>
              )}
            </div>
          </Field>
          {cfg.filePath && (
            <Field label="Text in the file" hint="{name} and {count} are filled in, e.g. “Deaths: 7”.">
              <input value={cfg.format} maxLength={120} onChange={(e) => set({ format: e.target.value })} />
            </Field>
          )}
          <div className="row row--tight">
            <Btn variant="quiet" onClick={() => dispatch({ kind: 'setCounter', name: cfg.name, value: 0 })}>
              Reset {cfg.name} to 0 now
            </Btn>
          </div>
        </>
      );
    }

    case 'media': {
      const cfg = action.config as ActionConfigMap['media'];
      const isVolume = cfg.command === 'volumeUp' || cfg.command === 'volumeDown';
      return (
        <>
          <Field label="Key" hint="Works like the media keys on a keyboard: Spotify, YouTube in the browser, and most players.">
            <select value={cfg.command} onChange={(e) => set({ command: e.target.value })}>
              <option value="playPause">Play / pause</option>
              <option value="next">Next track</option>
              <option value="previous">Previous track</option>
              <option value="stop">Stop playback</option>
              <option value="volumeUp">Volume up</option>
              <option value="volumeDown">Volume down</option>
              <option value="mute">Mute / unmute all sound</option>
            </select>
          </Field>
          {isVolume && (
            <Field label={`Change per press: ${cfg.steps * 2}%`}>
              <input type="range" min={1} max={25} value={cfg.steps} onChange={(e) => set({ steps: Number(e.target.value) })} />
            </Field>
          )}
        </>
      );
    }

    case 'clipboard': {
      const cfg = action.config as ActionConfigMap['clipboard'];
      return (
        <>
          <Field label="What to do">
            <select value={cfg.mode} onChange={(e) => set({ mode: e.target.value })}>
              <option value="copy">Copy text to the clipboard</option>
              <option value="paste">Copy, then paste it</option>
              <option value="type">Type the text out</option>
              <option value="clear">Clear the clipboard</option>
            </select>
          </Field>
          {cfg.mode !== 'clear' && (
            <Field label="Text">
              <textarea rows={3} value={cfg.text} onChange={(e) => set({ text: e.target.value })} />
            </Field>
          )}
          {(cfg.mode === 'paste' || cfg.mode === 'type') && (
            <Toggle
              checked={cfg.blurFirst}
              onChange={(v) => set({ blurFirst: v })}
              label="Give focus back to the previous window first"
            />
          )}
        </>
      );
    }

    case 'delay': {
      const cfg = action.config as ActionConfigMap['delay'];
      return (
        <div className="row">
          <Field label="Wait (ms)">
            <input type="number" min={0} max={MAX_DELAY_MS} value={cfg.ms} onChange={(e) => set({ ms: clampMs(e.target.value) })} />
          </Field>
          <Field label="Wait (seconds)">
            <input
              type="number"
              min={0}
              step={0.1}
              value={Math.round(cfg.ms / 100) / 10}
              onChange={(e) => set({ ms: clampMs(String(Number(e.target.value) * 1000)) })}
            />
          </Field>
        </div>
      );
    }

    case 'navigate': {
      const cfg = action.config as ActionConfigMap['navigate'];
      return (
        <>
          <Field label="Where to go">
            <select value={cfg.target} onChange={(e) => set({ target: e.target.value })}>
              <option value="page">A specific page</option>
              <option value="next">Next page</option>
              <option value="prev">Previous page</option>
              <option value="home">First page</option>
              <option value="back">Back</option>
            </select>
          </Field>
          {cfg.target === 'page' && (
            <Field label="Page">
              <select value={cfg.pageId ?? ''} onChange={(e) => set({ pageId: e.target.value || undefined })}>
                <option value="">— pick a page —</option>
                {pages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
        </>
      );
    }

    default:
      return <p className="muted">This action type is not supported in this version.</p>;
  }
}

function ButtonBrowserPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const browsers = withSaved(useBrowsers(), value);
  if (browsers.length === 0) return null; // not Windows, or nothing found: the default browser is used
  return (
    <Field label="Open with">
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Browser from Settings</option>
        <option value="::default">Windows default browser</option>
        {browsers.map((b) => (
          <option key={b.path} value={b.path}>
            {b.name}
          </option>
        ))}
      </select>
    </Field>
  );
}

type StartApp = { name: string; appId: string };
let appsCache: StartApp[] | null = null;

/** "Pick an app…": every Start-menu app, Microsoft Store apps included, with a search box. */
function AppPickerButton({ onPick }: { onPick: (app: StartApp) => void }) {
  const [open, setOpen] = useState(false);
  const [apps, setApps] = useState<StartApp[] | null>(appsCache);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  const load = async () => {
    setOpen(true);
    if (appsCache) return;
    const res = await window.tropdeck.system.apps();
    if (res.ok) {
      appsCache = res.apps;
      setApps(res.apps);
    } else {
      setError(res.error || 'Could not read the Start menu.');
      setApps([]);
    }
  };

  const q = query.trim().toLowerCase();
  const shown = (apps ?? []).filter((a) => !q || a.name.toLowerCase().includes(q)).slice(0, 200);

  return (
    <>
      <Btn onClick={() => (open ? setOpen(false) : void load())}>Pick an app…</Btn>
      {open && (
        <div className="apppicker" role="dialog" aria-label="Pick an app">
          <input
            autoFocus
            placeholder="Search apps, e.g. Claude"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                e.stopPropagation();
                setOpen(false);
              }
              if (e.key === 'Enter' && shown[0]) {
                onPick(shown[0]);
                setOpen(false);
              }
            }}
          />
          {apps === null && <p className="muted">Reading your Start menu…</p>}
          {error && <p className="muted">{error}</p>}
          {apps !== null && !error && shown.length === 0 && <p className="muted">No app matches “{query}”.</p>}
          <ul>
            {shown.map((a) => (
              <li key={a.appId}>
                <button
                  type="button"
                  onClick={() => {
                    onPick(a);
                    setOpen(false);
                  }}
                >
                  {a.name}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}
