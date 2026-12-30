import React, { useEffect, useState } from 'react';
import { DeckButton } from '@shared/types';
import { createButton } from '@shared/defaults';
import { useApp } from './state/store';
import { audioEngine } from './audio/AudioEngine';
import { macroExecutor } from './actions/executor';
import TopBar from './components/TopBar';
import ButtonGrid from './components/ButtonGrid';
import ButtonEditor from './components/ButtonEditor';
import SettingsModal from './components/SettingsModal';
import WhatsNew from './components/WhatsNew';
import Soundboard from './components/Soundboard';
import ProfilesModal from './components/ProfilesModal';
import LogsModal from './components/LogsModal';
import Toasts from './components/Toasts';
import Hero from './components/Hero';
import { Btn } from './components/ui';

export default function App() {
  const {
    ready,
    data,
    dispatch,
    profile,
    page,
    pageId,
    setPageId,
    panels,
    setPanel,
    locked,
    running,
    playing,
    obs,
    toast,
    pad
  } = useApp();

  const [editing, setEditing] = useState<{ button: DeckButton; index: number; isNew: boolean } | null>(null);
  const [renamingPage, setRenamingPage] = useState(false);

  // Stop everything when the window goes away so nothing keeps playing in the tray.
  useEffect(() => {
    const cleanup = () => {
      audioEngine.stopAll();
      macroExecutor.stopAll();
    };
    window.addEventListener('beforeunload', cleanup);
    return () => window.removeEventListener('beforeunload', cleanup);
  }, []);

  if (!ready) {
    return (
      <div className="boot">
        <div className="boot__pulse" aria-hidden="true" />
        <p>Loading your deck…</p>
      </div>
    );
  }

  const openNew = (index: number) => {
    if (locked) return;
    setEditing({ button: createButton(), index, isNew: true });
  };

  const save = (button: DeckButton) => {
    if (!editing) return;
    if (editing.isNew) dispatch({ kind: 'placeButton', pageId: page.id, index: editing.index, button });
    else dispatch({ kind: 'updateButton', button });
    setEditing(null);
    toast('success', editing.isNew ? `Added "${button.name}"` : `Saved "${button.name}"`);
  };

  return (
    <div className="app" style={{ ['--accent' as string]: data.settings.general.accent }}>
      <TopBar />

      {data.settings.ui.showWelcome && <Hero />}

      <nav className="pages">
        <div className="pages__tabs" role="tablist">
          {profile.pages.map((p) => (
            <button
              key={p.id}
              role="tab"
              aria-selected={p.id === pageId}
              className={p.id === pageId ? 'is-active' : ''}
              onClick={() => setPageId(p.id)}
            >
              {p.name}
            </button>
          ))}
          {!locked && (
            <button
              className="pages__add"
              title="Add a page"
              onClick={() => dispatch({ kind: 'addPage', profileId: profile.id, name: `Page ${profile.pages.length + 1}` })}
            >
              +
            </button>
          )}
        </div>

        {!data.settings.ui.showWelcome && (
          <button
            className="link-btn"
            onClick={() =>
              dispatch({ kind: 'setSettings', settings: { ...data.settings, ui: { ...data.settings.ui, showWelcome: true } } })
            }
          >
            Show welcome
          </button>
        )}

        {!locked && (
          <div className="pages__tools">
            {renamingPage ? (
              <input
                autoFocus
                defaultValue={page.name}
                onBlur={(e) => {
                  dispatch({ kind: 'renamePage', pageId: page.id, name: e.target.value });
                  setRenamingPage(false);
                }}
                onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
              />
            ) : (
              <Btn variant="quiet" onClick={() => setRenamingPage(true)}>Rename page</Btn>
            )}
            <label className="gridsize">
              Rows
              <input
                type="number"
                min={1}
                max={12}
                value={page.rows}
                onChange={(e) =>
                  dispatch({ kind: 'resizePage', pageId: page.id, rows: Number(e.target.value) || 1, cols: page.cols })
                }
              />
            </label>
            <label className="gridsize">
              Columns
              <input
                type="number"
                min={1}
                max={12}
                value={page.cols}
                onChange={(e) =>
                  dispatch({ kind: 'resizePage', pageId: page.id, rows: page.rows, cols: Number(e.target.value) || 1 })
                }
              />
            </label>
            <Btn
              variant="quiet"
              disabled={profile.pages.length <= 1}
              onClick={async () => {
                const okToDelete = await window.tropdeck.dialog.confirm({
                  title: 'Delete page',
                  message: `Delete the page "${page.name}"?`,
                  detail: 'Every button on it is removed.',
                  danger: true
                });
                if (okToDelete) dispatch({ kind: 'deletePage', pageId: page.id });
              }}
            >
              Delete page
            </Btn>
          </div>
        )}
      </nav>

      <main className="deck">
        <ButtonGrid onEdit={(button) => setEditing({ button, index: -1, isNew: false })} onCreate={openNew} />
      </main>

      <footer className="statusbar">
        <span className="muted">
          {profile.name} · {page?.name} · {page ? page.rows * page.cols : 0} slots
          {pad.status === 'connected' && ` · pad shows the top-left ${data.settings.hardware.rows}×${data.settings.hardware.cols}`}
        </span>
        <span className="spacer" />
        {obs.status !== 'connected' && <span className="muted">OBS not connected - OBS buttons wait until it is.</span>}
        {running.length > 0 && (
          <Btn variant="danger" onClick={() => macroExecutor.stopAll()}>
            Stop {running.length} running macro{running.length === 1 ? '' : 's'}
          </Btn>
        )}
        {playing.length > 0 && <Btn onClick={() => audioEngine.stopAll()}>Stop all sounds</Btn>}
        <Btn onClick={() => setPanel('logs', true)}>Log</Btn>
      </footer>

      {editing && (
        <ButtonEditor
          draft={editing.button}
          isNew={editing.isNew}
          onSave={save}
          onClose={() => setEditing(null)}
        />
      )}
      {panels.settings && <SettingsModal onClose={() => setPanel('settings', false)} />}
      {panels.soundboard && <Soundboard onClose={() => setPanel('soundboard', false)} />}
      {panels.profiles && <ProfilesModal onClose={() => setPanel('profiles', false)} />}
      {panels.logs && <LogsModal onClose={() => setPanel('logs', false)} />}

      <WhatsNew />
      <Toasts />
    </div>
  );
}
