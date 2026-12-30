import React, { useEffect, useState } from 'react';
import { LogEntry } from '@shared/types';
import { useApp } from '../state/store';
import { Btn, Modal, Segmented } from './ui';

export default function LogsModal({ onClose }: { onClose: () => void }) {
  const { toast } = useApp();
  const [entries, setEntries] = useState<LogEntry[]>([]);
  const [level, setLevel] = useState<'all' | 'warn' | 'error'>('all');

  useEffect(() => {
    void window.tropdeck.logs.get().then(setEntries);
    return window.tropdeck.logs.onEntry((entry) => setEntries((list) => [...list.slice(-499), entry]));
  }, []);

  const visible = entries.filter((e) =>
    level === 'all' ? true : level === 'warn' ? e.level !== 'info' : e.level === 'error'
  );

  return (
    <Modal
      title="Activity log"
      subtitle="Connection events, action failures and hotkey problems. Passwords are never written here."
      onClose={onClose}
      wide
      footer={
        <>
          <Btn onClick={() => void window.tropdeck.logs.openFolder()}>Open log folder</Btn>
          <Btn
            onClick={async () => {
              const result = await window.tropdeck.logs.export();
              if (result.ok) toast('success', 'Log exported', result.data);
              else if (result.error !== 'Export cancelled.') toast('error', 'Export failed', result.error);
            }}
          >
            Export log…
          </Btn>
          <span className="spacer" />
          <Btn variant="primary" onClick={onClose}>
            Close
          </Btn>
        </>
      }
    >
      <Segmented
        value={level}
        onChange={setLevel}
        options={[
          { value: 'all', label: 'Everything' },
          { value: 'warn', label: 'Warnings and errors' },
          { value: 'error', label: 'Errors only' }
        ]}
      />
      <div className="logview">
        {visible.length === 0 && <p className="muted">Nothing logged yet.</p>}
        {visible
          .slice()
          .reverse()
          .map((entry, i) => (
            <div key={`${entry.ts}-${i}`} className={`logline logline--${entry.level}`}>
              <span className="logline__time">{new Date(entry.ts).toLocaleTimeString()}</span>
              <span className="logline__scope">{entry.scope}</span>
              <span className="logline__msg">{entry.message}</span>
            </div>
          ))}
      </div>
    </Modal>
  );
}
