import { useUpdate } from './UpdateCard';
import React from 'react';
import { useApp } from '../state/store';
import { Btn } from './ui';

const OBS_TEXT: Record<string, string> = {
  connected: 'OBS',
  connecting: 'OBS…',
  disconnected: 'OBS off',
  error: 'OBS error'
};

const PAD_TEXT: Record<string, string> = {
  connected: 'Pad',
  searching: 'Pad…',
  off: 'Pad off',
  error: 'Pad busy',
  unsupported: 'Pad n/a'
};

export const TROPVERSE_URL = 'https://febolukbasi.github.io/TropVerse/';

export default function TopBar() {
  const update = useUpdate();
  const { data, dispatch, profile, obs, reconnectObs, setPanel, locked, setLocked, playing, pad, connectPad, openSettings } =
    useApp();

  return (
    <header className="topbar">
      <div className="topbar__brand">
        <span className="brand__tile" aria-hidden="true">
          Td
        </span>
        <span className="brand__name">TropDeck</span>
        <button
          className="brand__verse"
          title="Open the TropVerse - every Trop site in one place"
          onClick={() => void window.tropdeck.system.openUrl(TROPVERSE_URL)}
        >
          <span className="brand__dots" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          TropVerse
        </button>
      </div>

      <div className="topbar__profile">
        <select
          aria-label="Active profile"
          value={profile.id}
          onChange={(e) => dispatch({ kind: 'selectProfile', profileId: e.target.value })}
        >
          {data.profiles.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <Btn variant="quiet" onClick={() => setPanel('profiles', true)} title="Create, rename, import or export profiles">
          Profiles
        </Btn>
      </div>

      <div className="topbar__right">
        {playing.length > 0 && (
          <span className="pill pill--audio" title={`${playing.length} sound(s) playing`}>
            ♪ {playing.length}
          </span>
        )}
        {(update?.status === 'available' || update?.status === 'ready') && (
          <button
            className="pill pill--update"
            onClick={() => openSettings('general')}
            title={update.status === 'ready' ? 'Update downloaded: restart to finish' : `TropDeck ${update.next} is available`}
          >
            {update.status === 'ready' ? 'Restart to update' : 'Update'}
          </button>
        )}
        {obs.streaming && <span className="pill pill--live">LIVE</span>}
        {obs.recording && <span className="pill pill--rec">{obs.recordPaused ? 'PAUSED' : 'REC'}</span>}

        <button
          className={`status status--${pad.status === 'searching' ? 'connecting' : pad.status === 'connected' ? 'connected' : pad.status === 'off' ? 'disconnected' : 'error'}`}
          onClick={() => (pad.status === 'connected' ? openSettings('pad') : void connectPad())}
          title={`${pad.message}\n${pad.status === 'connected' ? 'Click for pad settings' : 'Click to connect'}`}
        >
          <span className="status__led" aria-hidden="true" />
          {PAD_TEXT[pad.status] ?? 'Pad'}
        </button>

        <button
          className={`status status--${obs.status}`}
          onClick={reconnectObs}
          title={`${obs.message}\nClick to reconnect`}
        >
          <span className="status__led" aria-hidden="true" />
          {OBS_TEXT[obs.status] ?? obs.status}
        </button>

        <Btn variant="quiet" onClick={() => setPanel('soundboard', true)} title="Sound library">
          Sounds
        </Btn>
        <Btn
          onClick={() => setLocked(!locked)}
          variant={locked ? 'primary' : 'quiet'}
          title={locked ? 'Editing is locked' : 'Lock editing so buttons cannot be moved by accident'}
        >
          {locked ? 'Locked' : 'Editing'}
        </Btn>
        <button className="icon-btn icon-btn--round" onClick={() => openSettings()} title="Settings" aria-label="Settings">
          ⚙︎
        </button>
      </div>
    </header>
  );
}
