import React, { useState } from 'react';
import { AppSettings, HardwareSettings } from '@shared/types';
import { useApp } from '../state/store';
import { padKeyToSlot } from '../hardware/padLink';
import { Btn, Field, Segmented, Toggle } from './ui';
import firmware from '@firmware/code.py?raw';

export const GUIDE_URL = 'https://github.com/febolukbasi/TropDeck/blob/main/docs/BUILD-GUIDE.md';
const CIRCUITPY_URL = 'https://circuitpython.org/board/raspberry_pi_pico/';
const BUNDLE_URL = 'https://circuitpython.org/libraries';

/** Pad tab of Settings. Changes apply straight away so you can see them on the pad. */
export default function PadSettings({ settings, save }: { settings: AppSettings; save: (s: AppSettings) => void }) {
  const { pad, page, connectPad, toast } = useApp();
  const hw = settings.hardware;
  const [showCode, setShowCode] = useState(false);
  const set = (part: Partial<HardwareSettings>) => save({ ...settings, hardware: { ...hw, ...part } });
  const keys = hw.rows * hw.cols;

  return (
    <div className="editor__form">
      <div className={`padcard padcard--${pad.status}`}>
        <div className="padcard__state">
          <span className="status__led" aria-hidden="true" />
          <div>
            <strong>{pad.status === 'connected' ? 'Pad connected' : pad.status === 'off' ? 'Pad link off' : 'No pad yet'}</strong>
            <span className="muted">{pad.message}</span>
          </div>
        </div>
        {pad.status !== 'connected' && hw.enabled && (
          <Btn variant="primary" onClick={() => void connectPad()}>
            Connect pad
          </Btn>
        )}
      </div>

      <div className="padtest">
        <div className="padtest__grid" style={{ gridTemplateColumns: `repeat(${hw.cols}, 1fr)` }}>
          {Array.from({ length: keys }, (_, k) => {
            const slot = page ? padKeyToSlot(k, hw, page) : null;
            const button = slot === null || !page ? null : page.slots[slot];
            const held = pad.held.includes(k);
            return (
              <span
                key={k}
                className={`padtest__key${held ? ' is-held' : ''}${pad.lastKey === k ? ' is-last' : ''}`}
                style={{ ['--tc' as string]: button?.bgColor ?? 'transparent' }}
                title={button ? button.name : 'Empty'}
              >
                <b>{k + 1}</b>
                <small>{button ? button.name : '-'}</small>
              </span>
            );
          })}
        </div>
        <p className="muted padtest__hint">
          Press keys on the pad to test them. Each key runs the button in the same spot on the current page ("
          {page?.name}"). If the layout looks turned, change the orientation below.
        </p>
      </div>

      <Toggle checked={hw.enabled} onChange={(v) => set({ enabled: v })} label="Use the TropDeck pad" hint="Looks for it automatically and reconnects when you plug it back in." />
      <Toggle checked={hw.syncLeds} onChange={(v) => set({ syncLeds: v })} label="Light the pad keys in each button's colour" hint="OBS buttons glow brighter while their scene, mute or recording is on." />
      <Toggle checked={hw.mirrorPresses} onChange={(v) => set({ mirrorPresses: v })} label="Show pad presses on screen" />

      <div className="row">
        <Field label="Orientation" hint="Which way the USB cable points, seen from above, with you sitting in front of the pad.">
          <Segmented
            value={String(hw.rotation)}
            onChange={(v) => set({ rotation: Number(v) })}
            options={[
              { value: '90', label: 'Away from you' },
              { value: '180', label: 'Right' },
              { value: '270', label: 'Towards you' },
              { value: '0', label: 'Left' }
            ]}
          />
        </Field>
        <Field label="Dim keys when idle" hint="After this long without a press. Never while live or recording.">
          <select value={String(hw.idleDimMinutes)} onChange={(e) => set({ idleDimMinutes: Number(e.target.value) })}>
            <option value="0">Never</option>
            <option value="5">After 5 minutes</option>
            <option value="10">After 10 minutes</option>
            <option value="30">After 30 minutes</option>
            <option value="60">After 1 hour</option>
          </select>
        </Field>
        <Field label={`LED brightness (${hw.brightness})`}>
          <input type="range" min={1} max={31} value={hw.brightness} onChange={(e) => set({ brightness: Number(e.target.value) })} />
        </Field>
      </div>

      <h3 className="section-title">Firmware</h3>
      <ol className="steps">
        <li>
          Hold the white <b>BOOTSEL</b> button on the Pico while you plug it in. A drive called <b>RPI-RP2</b> opens.
        </li>
        <li>
          Drag the CircuitPython <code>.uf2</code> for "Raspberry Pi Pico" onto it.{' '}
          <button className="link-btn" onClick={() => void window.tropdeck.system.openUrl(CIRCUITPY_URL)}>
            Download CircuitPython
          </button>
        </li>
        <li>
          The drive comes back as <b>CIRCUITPY</b>. From the{' '}
          <button className="link-btn" onClick={() => void window.tropdeck.system.openUrl(BUNDLE_URL)}>
            library bundle
          </button>{' '}
          copy the <code>adafruit_hid</code> folder into <code>CIRCUITPY/lib</code>.
        </li>
        <li>Save the TropDeck firmware onto CIRCUITPY as <code>code.py</code>. The keys light up within a second.</li>
      </ol>
      <div className="row row--tight">
        <Btn
          variant="primary"
          onClick={async () => {
            const res = await window.tropdeck.hardware.saveFirmware(firmware);
            if (res.ok) toast('success', 'Firmware saved', `${res.data}\nIf that is the CIRCUITPY drive, the pad restarts by itself.`);
            else if (res.error !== 'cancelled') toast('error', 'Could not save the firmware', res.error);
          }}
        >
          Save code.py…
        </Btn>
        <Btn
          onClick={async () => {
            await navigator.clipboard.writeText(firmware);
            toast('success', 'Firmware copied');
          }}
        >
          Copy code
        </Btn>
        <Btn variant="quiet" onClick={() => setShowCode((v) => !v)}>
          {showCode ? 'Hide code' : 'Show code'}
        </Btn>
        <span className="spacer" />
        <Btn variant="quiet" onClick={() => void window.tropdeck.system.openUrl(GUIDE_URL)}>
          Build guide ↗
        </Btn>
      </div>
      {showCode && <pre className="codeview">{firmware}</pre>}
      <p className="muted">
        Without the app the pad still works on its own: it sends F13–F24 and Ctrl+Shift+F13–F16, which you can bind
        in OBS or any app.
      </p>
    </div>
  );
}
