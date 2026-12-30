import React, { useEffect, useState } from 'react';
import type { UpdateState } from '../../main/updater';
import { Btn } from './ui';

/** Live update state from the main process (GitHub Releases). */
export function useUpdate(): UpdateState | null {
  const [state, setState] = useState<UpdateState | null>(null);
  useEffect(() => {
    let alive = true;
    void window.tropdeck.update.state().then((s) => alive && setState(s));
    const off = window.tropdeck.update.onState(setState);
    return () => {
      alive = false;
      off();
    };
  }, []);
  return state;
}

function describe(s: UpdateState): string {
  switch (s.status) {
    case 'idle':
      return 'Check GitHub for a newer TropDeck.';
    case 'checking':
      return 'Checking GitHub…';
    case 'latest':
      return "You're on the newest version.";
    case 'available':
      return s.portable
        ? `Version ${s.next} is out. The portable app can't update itself, so download the new one (or use the installer, which updates with one click).`
        : `Version ${s.next} is out.`;
    case 'downloading':
      return `Downloading version ${s.next}… ${s.percent}%`;
    case 'ready':
      return `Version ${s.next} is downloaded. Restart TropDeck to finish.`;
    case 'unsupported':
      return s.reason;
    case 'error':
      return s.message;
  }
}

export default function UpdateCard() {
  const s = useUpdate();
  if (!s) return null;
  const busy = s.status === 'checking' || s.status === 'downloading';
  return (
    <div className="update-card">
      <div className="update-card__text">
        <strong>Updates</strong>
        <span className="muted">
          You have version {s.version}. {describe(s)}
        </span>
        {s.status === 'downloading' && (
          <div className="update-card__bar" aria-hidden="true">
            <div style={{ width: `${s.percent}%` }} />
          </div>
        )}
      </div>
      <div className="update-card__actions">
        {s.status === 'available' && (
          <Btn variant="primary" onClick={() => void window.tropdeck.update.download()}>
            {s.portable ? 'Download' : 'Update now'}
          </Btn>
        )}
        {s.status === 'ready' && (
          <Btn variant="primary" onClick={() => void window.tropdeck.update.install()}>
            Restart and update
          </Btn>
        )}
        {s.status !== 'available' && s.status !== 'ready' && (
          <Btn disabled={busy} onClick={() => void window.tropdeck.update.check()}>
            {busy ? 'Checking…' : 'Check for updates'}
          </Btn>
        )}
        <Btn variant="quiet" onClick={() => void window.tropdeck.update.openReleases()}>
          What's new
        </Btn>
      </div>
    </div>
  );
}
