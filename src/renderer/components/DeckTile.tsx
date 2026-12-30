import { useApp } from '../state/store';
import React, { useRef } from 'react';
import { DeckButton } from '@shared/types';
import { ACTION_LABELS } from '@shared/defaults';
import { RunState } from '../actions/executor';

function relativeTime(ts: number | null): string {
  if (!ts) return 'never';
  const diff = Date.now() - ts;
  if (diff < 60_000) return 'just now';
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86_400_000) return `${Math.floor(diff / 3_600_000)}h ago`;
  return `${Math.floor(diff / 86_400_000)}d ago`;
}

/** "OBS", "Play sound +2" - what the button does, in a few words, like TropVerse's card subtitles. */
export function describeButton(button: DeckButton, counters?: Record<string, number>): string {
  const steps = button.actions.filter((a) => a.enabled);
  if (steps.length === 0) return 'No actions yet';
  // Counter buttons show the live value, e.g. "Deaths: 7".
  const counter = steps.find((a) => a.type === 'counter');
  if (counter && counters) {
    const name = (counter.config as { name: string }).name;
    return `${name}: ${counters[name] ?? 0}`;
  }
  const first = ACTION_LABELS[steps[0].type] ?? steps[0].type;
  return steps.length > 1 ? `${first} +${steps.length - 1}` : first;
}

export default function DeckTile({
  button,
  index,
  locked,
  run,
  isDragOver,
  pressed,
  live,
  padKey,
  onRun,
  onHold,
  onStop,
  onEdit,
  onCreate,
  onContextMenu,
  onDragStart,
  onDragEnd,
  onDragOver,
  onDrop
}: {
  button: DeckButton | null;
  index: number;
  locked: boolean;
  run: RunState | null;
  isDragOver: boolean;
  pressed: boolean;
  live: { on: boolean; label: string } | null;
  padKey: number | null;
  onRun: () => void;
  onHold: () => void;
  onStop: () => void;
  onEdit: () => void;
  onCreate: () => void;
  onContextMenu: (e: React.MouseEvent) => void;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOver: () => void;
  onDrop: () => void;
}) {
  const counters = useApp().data.counters;
  const holdTimer = useRef<number | null>(null);
  const holdFired = useRef(false);

  const dragProps = {
    onDragOver: (e: React.DragEvent) => {
      if (locked) return;
      e.preventDefault();
      onDragOver();
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      onDrop();
    }
  };

  const padBadge = padKey !== null && <span className="tile__pad" title={`Pad key ${padKey + 1}`}>{padKey + 1}</span>;

  if (!button) {
    return (
      <button
        className={`tile tile--empty${isDragOver ? ' is-dragover' : ''}${pressed ? ' is-pressed' : ''}`}
        onClick={() => !locked && onCreate()}
        onContextMenu={onContextMenu}
        title={locked ? 'Editing is locked' : 'Add a button'}
        aria-label={`Empty slot ${index + 1}`}
        {...dragProps}
      >
        <span className="tile__plus" aria-hidden="true">+</span>
        {padBadge}
      </button>
    );
  }

  const progress = run ? Math.round((run.step / Math.max(run.total, 1)) * 100) : 0;
  const hasHold = button.holdActions.some((a) => a.enabled);

  const clearHold = () => {
    if (holdTimer.current) window.clearTimeout(holdTimer.current);
    holdTimer.current = null;
  };

  const classes = [
    'tile',
    run ? 'is-running' : '',
    button.enabled ? '' : 'is-off',
    isDragOver ? 'is-dragover' : '',
    pressed ? 'is-pressed' : '',
    live?.on ? 'is-live' : '',
    live && !live.on ? 'is-idle' : ''
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div
      className={classes}
      style={{ ['--tc' as string]: button.bgColor, color: button.textColor }}
      draggable={!locked}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      onContextMenu={onContextMenu}
      title={button.description || button.name}
      {...dragProps}
    >
      <button
        className="tile__hit"
        onPointerDown={(e) => {
          holdFired.current = false;
          if (!hasHold || run || e.button !== 0) return;
          clearHold();
          holdTimer.current = window.setTimeout(() => {
            holdFired.current = true;
            onHold();
          }, button.holdMs);
        }}
        onPointerUp={clearHold}
        onPointerLeave={clearHold}
        onClick={() => {
          if (holdFired.current) {
            holdFired.current = false;
            return;
          }
          if (run) onStop();
          else onRun();
        }}
        onDoubleClick={(e) => {
          if (!locked) {
            e.stopPropagation();
            onEdit();
          }
        }}
        aria-label={button.name}
      >
        <span className="tile__badge" aria-hidden="true">
          {button.imagePath ? (
            <img src={window.tropdeck.system.mediaUrl(button.imagePath)} alt="" />
          ) : (
            <span className="tile__emoji">{button.emoji || button.name.slice(0, 2)}</span>
          )}
        </span>
        <span className="tile__text">
          <span className="tile__name">{button.name}</span>
          {live?.on ? (
            <span className="tile__sub tile__sub--live">
              <i aria-hidden="true" />
              {live.label}
            </span>
          ) : (
            <span className="tile__sub">
              {describeButton(button, counters)}
              {hasHold && <span className="tile__hold"> · hold for more</span>}
            </span>
          )}
        </span>
      </button>

      <span className="tile__rail" aria-hidden="true">
        <span className="tile__rail-fill" style={{ width: `${progress}%` }} />
      </span>

      <span className="tile__foot">
        {padBadge}
        {button.globalHotkey && <span className="tile__key">{button.globalHotkey}</span>}
        {button.showCounter && <span>{button.useCount}×</span>}
        {button.showLastUsed && <span>{relativeTime(button.lastUsed)}</span>}
      </span>

      {!locked && (
        <button className="tile__edit" onClick={onEdit} title="Edit button" aria-label={`Edit ${button.name}`}>
          ✎
        </button>
      )}

      {run && <span className="tile__step">{`${run.step}/${run.total}`}</span>}
    </div>
  );
}
