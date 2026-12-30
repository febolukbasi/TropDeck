import React, { useState } from 'react';

const IGNORED = ['Control', 'Shift', 'Alt', 'Meta'];

function labelFor(e: React.KeyboardEvent): string | null {
  if (IGNORED.includes(e.key)) return null;
  const parts: string[] = [];
  if (e.ctrlKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  if (e.metaKey) parts.push(process.platform === 'darwin' ? 'Cmd' : 'Win');

  let key = e.key;
  if (key === ' ') key = 'Space';
  else if (key.length === 1) key = key.toUpperCase();
  else if (/^Arrow/.test(key)) key = key.replace('Arrow', '');
  parts.push(key);
  return parts.join('+');
}

export default function HotkeyInput({
  value,
  onChange,
  placeholder = 'Click, then press keys'
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [capturing, setCapturing] = useState(false);

  return (
    <div className="hotkey">
      <input
        readOnly
        className={capturing ? 'is-capturing' : ''}
        value={capturing ? 'Press the keys…' : value}
        placeholder={placeholder}
        onFocus={() => setCapturing(true)}
        onBlur={() => setCapturing(false)}
        onKeyDown={(e) => {
          if (!capturing) return;
          e.preventDefault();
          if (e.key === 'Escape') {
            setCapturing(false);
            e.currentTarget.blur();
            return;
          }
          const combo = labelFor(e);
          if (combo) {
            onChange(combo);
            setCapturing(false);
            e.currentTarget.blur();
          }
        }}
      />
      <button type="button" className="btn btn--quiet" onClick={() => onChange('')} title="Clear shortcut">
        Clear
      </button>
    </div>
  );
}
