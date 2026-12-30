import React, { useEffect, useState } from 'react';
import { SoundEntry } from '@shared/types';
import { uid } from '@shared/defaults';
import { useApp } from '../state/store';
import { audioEngine } from '../audio/AudioEngine';
import { Btn, Empty, Modal } from './ui';

export default function Soundboard({ onClose }: { onClose: () => void }) {
  const { data, dispatch, playing, toast } = useApp();
  const [query, setQuery] = useState('');
  const [missing, setMissing] = useState<Record<string, boolean>>({});
  const [renaming, setRenaming] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const result: Record<string, boolean> = {};
      for (const sound of data.sounds) {
        result[sound.id] = !(await window.tropdeck.system.fileExists(sound.path));
      }
      if (!cancelled) setMissing(result);
    })();
    return () => {
      cancelled = true;
    };
  }, [data.sounds]);

  const filtered = data.sounds.filter((s) => s.name.toLowerCase().includes(query.trim().toLowerCase()));

  const importSounds = async () => {
    const files = await window.tropdeck.dialog.pickAudio();
    if (files.length === 0) return;
    const entries: SoundEntry[] = files.map((path) => ({
      id: uid('snd'),
      name: path.split(/[\\/]/).pop() ?? 'Sound',
      path,
      volume: data.settings.audio.defaultVolume,
      addedAt: Date.now(),
      tags: []
    }));
    dispatch({ kind: 'addSounds', sounds: entries });
    toast('success', `Added ${entries.length} sound${entries.length === 1 ? '' : 's'}`);
  };

  const relocate = async (sound: SoundEntry) => {
    const files = await window.tropdeck.dialog.pickAudio();
    if (files.length === 0) return;
    dispatch({ kind: 'updateSound', sound: { ...sound, path: files[0] } });
    toast('success', `"${sound.name}" points to the new file`);
  };

  return (
    <Modal
      title="Sound library"
      subtitle="Files stay where they are on disk. TropDeck only remembers where to find them."
      onClose={onClose}
      wide
      footer={
        <>
          <Btn onClick={() => audioEngine.stopAll()} disabled={playing.length === 0}>
            Stop all sounds
          </Btn>
          <span className="spacer" />
          <Btn variant="primary" onClick={() => void importSounds()}>
            Add sounds…
          </Btn>
        </>
      }
    >
      <div className="soundbar">
        <input
          placeholder="Search sounds"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          aria-label="Search sounds"
        />
        <span className="muted">{data.sounds.length} in library</span>
      </div>

      {playing.length > 0 && (
        <div className="playing">
          {playing.map((p) => (
            <span key={p.id} className="playing__chip">
              ♪ {p.label}
              <button onClick={() => audioEngine.togglePause(p.id)} title={p.paused ? 'Resume' : 'Pause'}>
                {p.paused ? '▶' : '❚❚'}
              </button>
              <button onClick={() => audioEngine.stop(p.id)} title="Stop">
                ✕
              </button>
            </span>
          ))}
        </div>
      )}

      {data.sounds.length === 0 ? (
        <Empty
          icon="🎵"
          title="No sounds yet"
          detail="Add MP3, WAV or OGG files, then use them in a Play sound action."
          action={
            <Btn variant="primary" onClick={() => void importSounds()}>
              Add sounds…
            </Btn>
          }
        />
      ) : (
        <ul className="soundlist">
          {filtered.map((sound) => (
            <li key={sound.id} className={missing[sound.id] ? 'is-missing' : ''}>
              <div className="soundlist__main">
                {renaming === sound.id ? (
                  <input
                    autoFocus
                    defaultValue={sound.name}
                    onBlur={(e) => {
                      dispatch({ kind: 'updateSound', sound: { ...sound, name: e.target.value.trim() || sound.name } });
                      setRenaming(null);
                    }}
                    onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                  />
                ) : (
                  <button className="soundlist__name" onDoubleClick={() => setRenaming(sound.id)}>
                    {sound.name}
                  </button>
                )}
                <span className="soundlist__path" title={sound.path}>
                  {missing[sound.id] ? 'This sound file could not be found.' : sound.path}
                </span>
              </div>

              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={sound.volume}
                title={`Volume ${Math.round(sound.volume * 100)}%`}
                onChange={(e) => dispatch({ kind: 'updateSound', sound: { ...sound, volume: Number(e.target.value) } })}
              />

              <div className="soundlist__tools">
                {missing[sound.id] ? (
                  <Btn onClick={() => void relocate(sound)}>Locate…</Btn>
                ) : (
                  <Btn
                    onClick={() =>
                      audioEngine
                        .preview(sound.path, sound.volume, sound.name)
                        .catch((err) => toast('error', 'Sound could not be played', String(err.message ?? err)))
                    }
                  >
                    Play
                  </Btn>
                )}
                <Btn onClick={() => setRenaming(sound.id)}>Rename</Btn>
                <Btn
                  variant="danger"
                  onClick={async () => {
                    const okToDelete = await window.tropdeck.dialog.confirm({
                      title: 'Remove sound',
                      message: `Remove "${sound.name}" from the library?`,
                      detail: 'The file on your computer is not deleted.',
                      danger: true
                    });
                    if (okToDelete) dispatch({ kind: 'deleteSound', soundId: sound.id });
                  }}
                >
                  Remove
                </Btn>
              </div>
            </li>
          ))}
          {filtered.length === 0 && <li className="muted">No sounds match "{query}".</li>}
        </ul>
      )}
    </Modal>
  );
}
