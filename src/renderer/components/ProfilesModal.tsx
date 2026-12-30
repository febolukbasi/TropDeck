import React, { useState } from 'react';
import { Profile } from '@shared/types';
import { ACTION_LABELS } from '@shared/defaults';
import { PRESETS } from '@shared/presets';
import { useApp } from '../state/store';
import { Btn, Field, Modal } from './ui';

export default function ProfilesModal({ onClose }: { onClose: () => void }) {
  const { data, dispatch, profile, toast } = useApp();
  const [newName, setNewName] = useState('');
  const [pending, setPending] = useState<{ profile: Profile; risk: { type: string; count: number }[] } | null>(null);

  const importProfile = async () => {
    const result = await window.tropdeck.data.importProfile();
    if (!result.ok) {
      if (result.error !== 'Import cancelled.') toast('error', 'Import failed', result.error);
      return;
    }
    const payload = result.data!;
    if (data.settings.general.confirmDangerousActions) setPending(payload);
    else {
      dispatch({ kind: 'importProfile', profile: payload.profile });
      toast('success', `Imported "${payload.profile.name}"`);
    }
  };

  if (pending) {
    return (
      <Modal
        title="Review this profile before adding it"
        subtitle="Imported profiles can launch programs and press keys. Check what is inside."
        onClose={() => setPending(null)}
        footer={
          <>
            <Btn onClick={() => setPending(null)}>Cancel</Btn>
            <span className="spacer" />
            <Btn
              variant="primary"
              onClick={() => {
                dispatch({ kind: 'importProfile', profile: pending.profile });
                toast('success', `Imported "${pending.profile.name}"`);
                setPending(null);
              }}
            >
              Add this profile
            </Btn>
          </>
        }
      >
        <p>
          <strong>{pending.profile.name}</strong> — {pending.profile.pages.length} page(s)
        </p>
        <ul className="risklist">
          {pending.risk.length === 0 && <li className="muted">No actions inside this profile.</li>}
          {pending.risk.map((r) => (
            <li key={r.type} className={r.type === 'launch' || r.type === 'hotkey' ? 'is-warn' : ''}>
              <span>{ACTION_LABELS[r.type as keyof typeof ACTION_LABELS] ?? r.type}</span>
              <span className="muted">{r.count}×</span>
            </li>
          ))}
        </ul>
        <p className="muted">Nothing runs until you press a button yourself.</p>
      </Modal>
    );
  }

  return (
    <Modal
      title="Profiles and pages"
      onClose={onClose}
      wide
      footer={
        <>
          <Btn onClick={() => void importProfile()}>Import profile…</Btn>
          <Btn
            onClick={async () => {
              const result = await window.tropdeck.data.exportProfile(profile);
              if (result.ok) toast('success', `Exported "${profile.name}"`, result.data);
              else if (result.error !== 'Export cancelled.') toast('error', 'Export failed', result.error);
            }}
          >
            Export "{profile.name}"
          </Btn>
          <span className="spacer" />
          <Btn variant="primary" onClick={onClose}>
            Done
          </Btn>
        </>
      }
    >
      <Field label="Create a profile">
        <div className="row row--tight">
          <input
            value={newName}
            placeholder="For example: Gaming"
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && newName.trim()) {
                dispatch({ kind: 'addProfile', name: newName });
                setNewName('');
              }
            }}
          />
          <Btn
            variant="primary"
            disabled={!newName.trim()}
            onClick={() => {
              dispatch({ kind: 'addProfile', name: newName });
              setNewName('');
              toast('success', 'Profile created');
            }}
          >
            Create
          </Btn>
        </div>
      </Field>

      <h3 className="section-title">Add a preset</h3>
      <p className="muted">Ready-made profiles to start from. Each one becomes a normal profile you can change or delete.</p>
      <div className="presets">
        {PRESETS.map((preset) => (
          <div key={preset.id} className="preset">
            <span className="preset__emoji" aria-hidden="true">
              {preset.emoji}
            </span>
            <div className="preset__text">
              <strong>{preset.name}</strong>
              <span className="muted">{preset.description}</span>
            </div>
            <Btn
              onClick={() => {
                const built = preset.build();
                dispatch({ kind: 'importProfile', profile: built });
                dispatch({ kind: 'selectProfile', profileId: built.id });
                toast('success', `Added "${preset.name}"`, 'It is selected now. Rename, change or delete it any time.');
              }}
            >
              Add
            </Btn>
          </div>
        ))}
      </div>

      <h3 className="section-title">Your profiles</h3>
      <ul className="profilelist">
        {data.profiles.map((p) => (
          <li key={p.id} className={p.id === profile.id ? 'is-active' : ''}>
            <NameInput
              value={p.name}
              onCommit={(name) => dispatch({ kind: 'renameProfile', profileId: p.id, name })}
              label={`Name of profile ${p.name}`}
            />
            <span className="muted">{p.pages.length} page(s)</span>
            <div className="row row--tight">
              <Btn onClick={() => dispatch({ kind: 'selectProfile', profileId: p.id })} disabled={p.id === profile.id}>
                Use
              </Btn>
              <Btn onClick={() => dispatch({ kind: 'duplicateProfile', profileId: p.id })}>Duplicate</Btn>
              <Btn
                variant="danger"
                disabled={data.profiles.length <= 1}
                onClick={async () => {
                  const okToDelete = await window.tropdeck.dialog.confirm({
                    title: 'Delete profile',
                    message: `Delete "${p.name}"?`,
                    detail: 'Every page and button inside it is removed.',
                    danger: true
                  });
                  if (okToDelete) {
                    dispatch({ kind: 'deleteProfile', profileId: p.id });
                    toast('info', `Deleted "${p.name}"`);
                  }
                }}
              >
                Delete
              </Btn>
            </div>
          </li>
        ))}
      </ul>
    </Modal>
  );
}

/** Lets you type freely (spaces, clearing it to retype); saves as you go, tidies up when you leave the box. */
function NameInput({ value, onCommit, label }: { value: string; onCommit: (name: string) => void; label: string }) {
  const [draft, setDraft] = useState(value);
  const [editing, setEditing] = useState(false);
  return (
    <input
      value={editing ? draft : value}
      aria-label={label}
      maxLength={60}
      onFocus={() => {
        setDraft(value);
        setEditing(true);
      }}
      onChange={(e) => {
        setDraft(e.target.value);
        if (e.target.value.trim()) onCommit(e.target.value);
      }}
      onBlur={() => setEditing(false)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}
