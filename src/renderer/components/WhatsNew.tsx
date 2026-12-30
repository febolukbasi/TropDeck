import React, { useEffect, useState } from 'react';
import { CHANGELOG } from '@shared/changelog';
import { useApp } from '../state/store';
import { Btn, Modal } from './ui';

/** After an update, shows once what changed in this version. */
export default function WhatsNew() {
  const { data, dispatch } = useApp();
  const [version, setVersion] = useState<string | null>(null);

  useEffect(() => {
    void window.tropdeck.app.version().then(setVersion);
  }, []);

  const unseen = Boolean(version) && data.settings.ui.lastSeenVersion !== version;
  const entry = version ? CHANGELOG.find((c) => c.version === version) : undefined;

  const close = () =>
    dispatch({
      kind: 'setSettings',
      settings: { ...data.settings, ui: { ...data.settings.ui, lastSeenVersion: version ?? '' } }
    });

  // A version without notes just records itself quietly.
  useEffect(() => {
    if (unseen && !entry) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unseen, entry]);

  if (!unseen || !entry || !version) return null;

  return (
    <Modal
      title={`What's new in TropDeck ${version}`}
      onClose={close}
      footer={
        <>
          <Btn variant="quiet" onClick={() => void window.tropdeck.update.openReleases()}>
            All releases
          </Btn>
          <Btn variant="primary" onClick={close}>
            Nice
          </Btn>
        </>
      }
    >
      <ul className="whatsnew">
        {entry.notes.map((n) => (
          <li key={n}>{n}</li>
        ))}
      </ul>
    </Modal>
  );
}
