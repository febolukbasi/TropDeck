import React, { useEffect, useMemo, useRef, useState } from 'react';
import { DeckButton, PressSource } from '@shared/types';
import { useApp } from '../state/store';
import { describeButton } from './DeckTile';

const WEEK = 7 * 24 * 60 * 60 * 1000;

function greeting(now = new Date()): string {
  const h = now.getHours();
  if (h < 5) return 'Up late.';
  if (h < 12) return 'Good morning.';
  if (h < 18) return 'Good afternoon.';
  return 'Good evening.';
}

function ago(ts: number): string {
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} min ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)} h ago`;
  const days = Math.floor(diff / 86_400_000);
  return days === 1 ? 'yesterday' : `${days} days ago`;
}

const SOURCE_TEXT: Record<PressSource, string> = {
  pad: 'from the pad',
  screen: 'on screen',
  hotkey: 'by shortcut',
  search: 'from search'
};

interface Hit {
  button: DeckButton;
  pageId: string;
  pageName: string;
}

/** Search every button in the profile and run it with Enter - TropVerse's search bar, for buttons. */
function ButtonSearch() {
  const { profile, runButton, setPageId } = useApp();
  const [query, setQuery] = useState('');
  const [cursor, setCursor] = useState(0);
  const [open, setOpen] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // "/" focuses search from anywhere, like on TropVerse.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement)?.closest('input, textarea, select, [contenteditable]');
      if (e.key === '/' && !typing) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const hits: Hit[] = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    const out: Hit[] = [];
    for (const page of profile.pages) {
      for (const button of page.slots) {
        if (!button) continue;
        const text = `${button.name} ${button.description} ${describeButton(button)} ${page.name}`.toLowerCase();
        if (text.includes(q)) out.push({ button, pageId: page.id, pageName: page.name });
      }
    }
    return out.slice(0, 7);
  }, [query, profile]);

  const run = (hit: Hit) => {
    void runButton(hit.button, { source: 'search' });
    setQuery('');
    setOpen(false);
    input.current?.blur();
  };

  return (
    <div className="search">
      <span className="search__icon" aria-hidden="true">⌕</span>
      <input
        ref={input}
        value={query}
        placeholder="Search buttons: scenes, sounds, mute…"
        aria-label="Search buttons"
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
        onChange={(e) => {
          setQuery(e.target.value);
          setCursor(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setCursor((c) => Math.min(c + 1, hits.length - 1));
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setCursor((c) => Math.max(c - 1, 0));
          } else if (e.key === 'Enter' && hits[cursor]) {
            if (e.shiftKey) {
              setPageId(hits[cursor].pageId);
              setQuery('');
            } else run(hits[cursor]);
          } else if (e.key === 'Escape') {
            setQuery('');
            input.current?.blur();
          }
        }}
      />
      <kbd className="search__kbd">/</kbd>

      {open && query.trim() && (
        <div className="search__results" role="listbox">
          {hits.length === 0 && <p className="search__empty">No button matches "{query}".</p>}
          {hits.map((hit, i) => (
            <button
              key={hit.button.id}
              role="option"
              aria-selected={i === cursor}
              className={`search__hit${i === cursor ? ' is-active' : ''}`}
              onMouseEnter={() => setCursor(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => run(hit)}
            >
              <span className="mini-tile" style={{ background: hit.button.bgColor }}>
                {hit.button.emoji || hit.button.name.slice(0, 2)}
              </span>
              <span className="search__name">{hit.button.name}</span>
              <span className="search__meta">
                {hit.pageName} · {describeButton(hit.button)}
              </span>
              <span className="search__go">Run ↵</span>
            </button>
          ))}
          {hits.length > 0 && <p className="search__tip">Enter runs it · Shift+Enter opens its page</p>}
        </div>
      )}
    </div>
  );
}

function SetupCard() {
  const { pad, obs, data, connectPad, openSettings, dispatch } = useApp();
  const firstPress = data.activity.some((a) => a.source === 'pad');
  const steps = [
    {
      done: pad.status === 'connected',
      title: 'Plug in the pad',
      detail: 'Pico H on the RGB Keypad, data USB cable.',
      action: { label: 'Connect', run: () => void connectPad() }
    },
    {
      done: pad.status === 'connected' && pad.keys > 0,
      title: 'Pad firmware',
      detail: 'Put code.py on the CIRCUITPY drive.',
      action: { label: 'Get it', run: () => openSettings('pad') }
    },
    {
      done: obs.status === 'connected',
      title: 'Connect OBS',
      detail: 'Tools → WebSocket Server Settings.',
      action: { label: 'Set up', run: () => openSettings('obs') }
    },
    {
      done: firstPress,
      title: 'Press a key on the pad',
      detail: 'It lights up here and on the pad.',
      action: null
    }
  ];
  const doneCount = steps.filter((s) => s.done).length;

  return (
    <div className="card card--setup">
      <div className="card__head">
        <h3>Get set up</h3>
        <span className="muted">
          {doneCount} of {steps.length}
        </span>
      </div>
      <div className="progress" aria-hidden="true">
        <span style={{ width: `${(doneCount / steps.length) * 100}%` }} />
      </div>
      <ol className="setup">
        {steps.map((s) => (
          <li key={s.title} className={s.done ? 'is-done' : ''}>
            <span className="setup__check" aria-hidden="true">
              {s.done ? '✓' : ''}
            </span>
            <span className="setup__text">
              <strong>{s.title}</strong>
              <span>{s.detail}</span>
            </span>
            {!s.done && s.action && (
              <button className="chip-btn" onClick={s.action.run}>
                {s.action.label}
              </button>
            )}
          </li>
        ))}
      </ol>
      <button
        className="link-btn"
        onClick={() =>
          dispatch({ kind: 'setSettings', settings: { ...data.settings, ui: { ...data.settings.ui, setupDismissed: true } } })
        }
      >
        {doneCount === steps.length ? 'All done - hide this' : 'Hide for now'}
      </button>
    </div>
  );
}

function ActivityCard() {
  const { data, dispatch } = useApp();
  const recent = data.activity.slice(0, 5);
  return (
    <div className="card card--activity">
      <div className="card__head">
        <h3>Recent activity</h3>
        {recent.length > 0 && (
          <button className="link-btn" onClick={() => dispatch({ kind: 'clearActivity' })}>
            Clear
          </button>
        )}
      </div>
      {recent.length === 0 ? (
        <p className="muted card__empty">Presses show up here, from the pad, the screen or a shortcut.</p>
      ) : (
        <ul className="activity">
          {recent.map((a, i) => (
            <li key={`${a.ts}-${i}`}>
              <span className="mini-tile mini-tile--plain">{a.emoji || a.name.slice(0, 2)}</span>
              <span className="activity__name">
                {a.name}
                {a.hold && <em> (hold)</em>}
              </span>
              <span className="activity__meta">
                {SOURCE_TEXT[a.source]} · {ago(a.ts)}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function Hero() {
  const { data, profile, pad, dispatch } = useApp();
  const [, tick] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => tick((n) => n + 1), 60_000);
    return () => window.clearInterval(t);
  }, []);

  const buttons = profile.pages.reduce((n, p) => n + p.slots.filter(Boolean).length, 0);
  const weekAgo = Date.now() - WEEK;
  const week = data.activity.filter((a) => a.ts >= weekAgo);
  const counts = new Map<string, { name: string; n: number }>();
  for (const a of week) counts.set(a.buttonId, { name: a.name, n: (counts.get(a.buttonId)?.n ?? 0) + 1 });
  const favourite = [...counts.values()].sort((a, b) => b.n - a.n)[0]?.name ?? '-';
  const showSetup = !data.settings.ui.setupDismissed;

  return (
    <section className="hero">
      <div className="hero__main">
        <p className="eyebrow">
          TropDeck · part of the TropVerse
          <button
            className="link-btn hero__hide"
            onClick={() =>
              dispatch({ kind: 'setSettings', settings: { ...data.settings, ui: { ...data.settings.ui, showWelcome: false } } })
            }
            title="Hide the welcome area to give the deck more room"
          >
            Hide
          </button>
        </p>
        <h1>
          {greeting()}
          <br />
          What are we pressing?
        </h1>
        <ButtonSearch />
        <div className="stats">
          <div>
            <strong>{buttons}</strong>
            <span>buttons</span>
          </div>
          <div>
            <strong>{week.length}</strong>
            <span>presses this week</span>
          </div>
          <div>
            <strong>{pad.status === 'connected' ? pad.keys || 16 : '-'}</strong>
            <span>pad keys live</span>
          </div>
          <div className="stats__fav">
            <strong>{favourite}</strong>
            <span>your favourite</span>
          </div>
        </div>
      </div>
      <aside className="hero__side">{showSetup ? <SetupCard /> : <ActivityCard />}</aside>
    </section>
  );
}
