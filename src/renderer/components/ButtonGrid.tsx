import React, { useState } from 'react';
import { DeckButton } from '@shared/types';
import { useApp } from '../state/store';
import DeckTile from './DeckTile';
import { liveState } from '@shared/live';
import { slotToPadKey } from '../hardware/padLink';
import ContextMenu, { MenuItem } from './ContextMenu';

export default function ButtonGrid({
  onEdit,
  onCreate
}: {
  onEdit: (button: DeckButton) => void;
  onCreate: (index: number) => void;
}) {
  const { page, dispatch, runButton, stopButton, running, locked, data, toast, obs, pad, padPressed } = useApp();
  const hw = data.settings.hardware;
  const padOn = pad.status === 'connected';
  const [menu, setMenu] = useState<{ x: number; y: number; items: MenuItem[] } | null>(null);
  const [dragFrom, setDragFrom] = useState<number | null>(null);
  const [dragOver, setDragOver] = useState<number | null>(null);

  if (!page) return null;

  const askDelete = async (button: DeckButton) => {
    if (data.settings.general.confirmDeleteButton) {
      const okToDelete = await window.tropdeck.dialog.confirm({
        title: 'Delete button',
        message: `Delete "${button.name}"?`,
        detail: 'The button and its actions are removed from this page.',
        danger: true
      });
      if (!okToDelete) return;
    }
    dispatch({ kind: 'deleteButton', buttonId: button.id });
    toast('info', `Deleted "${button.name}"`);
  };

  const openMenu = (e: React.MouseEvent, index: number, button: DeckButton | null) => {
    e.preventDefault();
    const items: MenuItem[] = button
      ? [
          { label: 'Run now', onSelect: () => void runButton(button) },
          ...(button.holdActions.some((a) => a.enabled)
            ? [{ label: 'Run hold action', onSelect: () => void runButton(button, { hold: true }) }]
            : []),
          {
            label: 'Stop',
            disabled: !running.some((r) => r.buttonId === button.id),
            onSelect: () => stopButton(button.id)
          },
          { label: '', separator: true },
          { label: 'Edit…', disabled: locked, onSelect: () => onEdit(button) },
          { label: 'Duplicate', disabled: locked, onSelect: () => dispatch({ kind: 'duplicateButton', buttonId: button.id }) },
          { label: '', separator: true },
          { label: 'Delete', danger: true, disabled: locked, onSelect: () => void askDelete(button) }
        ]
      : [{ label: 'Add button here', disabled: locked, onSelect: () => onCreate(index) }];
    setMenu({ x: e.clientX, y: e.clientY, items });
  };

  const onDrop = (index: number) => {
    if (dragFrom === null || locked) return;
    if (dragFrom !== index) {
      dispatch({
        kind: 'moveButton',
        fromPageId: page.id,
        fromIndex: dragFrom,
        toPageId: page.id,
        toIndex: index
      });
    }
    setDragFrom(null);
    setDragOver(null);
  };

  return (
    <div
      className="grid"
      style={{
        gridTemplateColumns: `repeat(${page.cols}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${page.rows}, minmax(0, 1fr))`
      }}
    >
      {page.slots.map((button, index) => (
        <DeckTile
          key={`${page.id}-${index}`}
          button={button}
          index={index}
          locked={locked}
          isDragOver={dragOver === index}
          run={running.find((r) => r.buttonId === button?.id) ?? null}
          pressed={padPressed.includes(index)}
          live={button ? liveState(button, obs) : null}
          padKey={padOn ? slotToPadKey(index, hw, page) : null}
          onRun={() => button && void runButton(button)}
          onHold={() => button && void runButton(button, { hold: true })}
          onStop={() => button && stopButton(button.id)}
          onEdit={() => button && onEdit(button)}
          onCreate={() => onCreate(index)}
          onContextMenu={(e) => openMenu(e, index, button)}
          onDragStart={() => setDragFrom(index)}
          onDragEnd={() => {
            setDragFrom(null);
            setDragOver(null);
          }}
          onDragOver={() => setDragOver(index)}
          onDrop={() => onDrop(index)}
        />
      ))}

      {menu && <ContextMenu x={menu.x} y={menu.y} items={menu.items} onClose={() => setMenu(null)} />}
    </div>
  );
}
