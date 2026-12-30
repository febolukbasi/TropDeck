import React, { useMemo, useState } from 'react';
import { DeckButton } from '@shared/types';
import { useApp } from '../state/store';
import { Btn, Field, Modal, Segmented, Toggle } from './ui';
import ActionEditor from './ActionEditor';
import HotkeyInput from './HotkeyInput';

const EMOJI = ['⭐', '🎬', '🎙️', '📯', '🎵', '☕', '🎮', '💬', '🔴', '⏺️', '📷', '🔇', '🚀', '🌐', '⏱️', '🧭', '🔥', '💜'];

/** The TropVerse tile palette - pastel badges that also look good on the pad's LEDs. */
export const PRESET_BG = ['#86cf6e', '#5bb5a2', '#5fc0e0', '#b89cf0', '#f08a9b', '#f0a060', '#e0d870', '#e0c79a', '#c9d3cf'];

export default function ButtonEditor({
  draft,
  isNew,
  onSave,
  onClose
}: {
  draft: DeckButton;
  isNew: boolean;
  onSave: (button: DeckButton) => void;
  onClose: () => void;
}) {
  const { profile, runButton, toast, hotkeyReports } = useApp();
  const [button, setButton] = useState<DeckButton>(draft);
  const [tab, setTab] = useState<'look' | 'actions' | 'hold' | 'behaviour'>(isNew ? 'look' : 'actions');

  const set = (patch: Partial<DeckButton>) => setButton((b) => ({ ...b, ...patch }));

  const hotkeyProblem = useMemo(
    () => hotkeyReports.find((r) => r.buttonId === button.id && !r.ok)?.reason,
    [hotkeyReports, button.id]
  );

  const nameOk = button.name.trim().length > 0;

  return (
    <Modal
      title={isNew ? 'New button' : `Edit "${draft.name}"`}
      subtitle="Changes are saved when you press Save."
      onClose={onClose}
      wide
      footer={
        <>
          <Btn onClick={() => void runButton(button)} title="Run this button without saving">
            Test run
          </Btn>
          <span className="spacer" />
          <Btn onClick={onClose}>Cancel</Btn>
          <Btn
            variant="primary"
            disabled={!nameOk}
            onClick={() => {
              if (!nameOk) {
                toast('error', 'Give the button a name first');
                return;
              }
              onSave({ ...button, name: button.name.trim() });
            }}
          >
            Save
          </Btn>
        </>
      }
    >
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'look', label: 'Look' },
          { value: 'actions', label: `Press (${button.actions.length})` },
          { value: 'hold', label: `Hold (${button.holdActions.length})` },
          { value: 'behaviour', label: 'Behaviour' }
        ]}
      />

      {tab === 'look' && (
        <div className="editor__look">
          <div className="editor__form">
            <Field label="Name">
              <input
                autoFocus
                value={button.name}
                maxLength={60}
                onChange={(e) => set({ name: e.target.value })}
                className={nameOk ? '' : 'is-invalid'}
              />
            </Field>
            <Field label="Description" hint="Shown as a tooltip on the deck.">
              <input value={button.description} maxLength={200} onChange={(e) => set({ description: e.target.value })} />
            </Field>

            <Field label="Emoji">
              <div className="emoji-grid">
                {EMOJI.map((e) => (
                  <button
                    key={e}
                    className={button.emoji === e ? 'is-active' : ''}
                    onClick={() => set({ emoji: e, imagePath: null })}
                    title={`Use ${e}`}
                  >
                    {e}
                  </button>
                ))}
                <input
                  className="emoji-grid__custom"
                  value={button.emoji}
                  maxLength={4}
                  onChange={(e) => set({ emoji: e.target.value })}
                  aria-label="Custom emoji or letter"
                />
              </div>
            </Field>

            <Field label="Image" hint="An image replaces the emoji. PNG, JPG, GIF, WEBP or SVG.">
              <div className="row row--tight">
                <Btn
                  onClick={async () => {
                    const file = await window.tropdeck.dialog.pickImage();
                    if (file) set({ imagePath: file });
                  }}
                >
                  Choose image…
                </Btn>
                <Btn disabled={!button.imagePath} onClick={() => set({ imagePath: null })}>
                  Remove image
                </Btn>
              </div>
            </Field>

            <div className="row">
              <Field label="Colour" hint="Badge colour on screen and LED colour on the pad.">
                <div className="row row--tight">
                  <input type="color" value={button.bgColor} onChange={(e) => set({ bgColor: e.target.value })} />
                  <div className="swatches">
                    {PRESET_BG.map((c) => (
                      <button key={c} style={{ background: c }} onClick={() => set({ bgColor: c })} aria-label={c} />
                    ))}
                  </div>
                </div>
              </Field>
              <Field label="Name colour">
                <input type="color" value={button.textColor} onChange={(e) => set({ textColor: e.target.value })} />
              </Field>
            </div>
          </div>

          <aside className="editor__preview">
            <span className="muted">Preview</span>
            <div className="tile tile--preview" style={{ ['--tc' as string]: button.bgColor, color: button.textColor }}>
              <span className="tile__hit">
                <span className="tile__badge">
                  {button.imagePath ? (
                    <img src={window.tropdeck.system.mediaUrl(button.imagePath)} alt="" />
                  ) : (
                    <span className="tile__emoji">{button.emoji || button.name.slice(0, 2)}</span>
                  )}
                </span>
                <span className="tile__text">
                  <span className="tile__name">{button.name || 'Untitled'}</span>
                  <span className="tile__sub">Key colour on the pad</span>
                </span>
              </span>
            </div>
            <span className="muted editor__ledhint">
              <i style={{ background: button.bgColor }} /> The pad lights this key in the badge colour.
            </span>
          </aside>
        </div>
      )}

      {tab === 'actions' && (
        <ActionEditor actions={button.actions} pages={profile.pages} onChange={(actions) => set({ actions })} />
      )}

      {tab === 'hold' && (
        <div className="editor__form">
          <p className="notice">
            Hold the key (on the pad or on screen) to run these steps instead of the normal ones. Example: tap to
            switch to your Gaming scene, hold to go to Starting soon. Leave empty for a plain button.
          </p>
          <Field label="Counts as a hold after" hint="Milliseconds. 500 feels natural; raise it if holds trigger by accident.">
            <input
              type="number"
              min={200}
              max={5000}
              step={50}
              value={button.holdMs}
              onChange={(e) => set({ holdMs: Math.max(200, Math.min(5000, Number(e.target.value) || 500)) })}
            />
          </Field>
          <ActionEditor actions={button.holdActions} pages={profile.pages} onChange={(holdActions) => set({ holdActions })} />
        </div>
      )}

      {tab === 'behaviour' && (
        <div className="editor__form">
          <Field label="Global shortcut" hint="Works even when TropDeck is in the background.">
            <HotkeyInput value={button.globalHotkey} onChange={(v) => set({ globalHotkey: v })} placeholder="No shortcut" />
          </Field>
          {hotkeyProblem && <p className="notice notice--warn">{hotkeyProblem}</p>}

          <Toggle checked={button.enabled} onChange={(v) => set({ enabled: v })} label="Button is active" />
          <Toggle
            checked={button.requireConfirm}
            onChange={(v) => set({ requireConfirm: v })}
            label="Ask before running"
            hint="Useful for things like stopping the stream."
          />
          <Toggle
            checked={button.preventDoubleRun}
            onChange={(v) => set({ preventDoubleRun: v })}
            label="Ignore extra clicks while it is running"
          />
          <Toggle
            checked={button.stopOnError}
            onChange={(v) => set({ stopOnError: v })}
            label="Stop the macro when a step fails"
            hint="Off means the remaining steps still run."
          />
          <Toggle checked={button.showCounter} onChange={(v) => set({ showCounter: v })} label="Show how often it was used" />
          <Toggle checked={button.showLastUsed} onChange={(v) => set({ showLastUsed: v })} label="Show when it was last used" />
        </div>
      )}
    </Modal>
  );
}
