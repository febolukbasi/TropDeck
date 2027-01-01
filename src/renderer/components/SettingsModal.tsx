import React, { useEffect, useState } from 'react';
import { AppSettings } from '@shared/types';
import { defaultSettings } from '@shared/defaults';
import { useApp } from '../state/store';
import { audioEngine } from '../audio/AudioEngine';
import { Btn, Field, Modal, Segmented, Toggle } from './ui';
import PadSettings from './PadSettings';
import UpdateCard from './UpdateCard';
import { useBrowsers, withSaved } from '../hooks/useBrowsers';

type Tab = 'general' | 'pad' | 'obs' | 'audio' | 'hotkeys' | 'data';

export default function SettingsModal({ onClose }: { onClose: () => void }) {
  const { data, dispatch, obs, toast, profile, hotkeyReports, setPanel, settingsTab } = useApp();
  const [tab, setTab] = useState<Tab>((settingsTab as Tab) || 'general');
  const [settings, setSettings] = useState<AppSettings>(data.settings);
  const [devices, setDevices] = useState<{ id: string; label: string }[]>([]);
  const [backups, setBackups] = useState<string[]>([]);
  const [storageDir, setStorageDir] = useState('');
  const [testing, setTesting] = useState(false);

  useEffect(() => {
    void audioEngine.listOutputDevices().then(setDevices);
    void window.tropdeck.data.listBackups().then(setBackups);
    void window.tropdeck.data.storageDir().then(setStorageDir);
  }, []);

  const patch = (part: Partial<AppSettings>) => setSettings((s) => ({ ...s, ...part }));
  const save = (next: AppSettings) => {
    setSettings(next);
    dispatch({ kind: 'setSettings', settings: next });
  };

  const hotkeyRows = profile.pages.flatMap((page) =>
    page.slots
      .filter((b) => b?.globalHotkey)
      .map((b) => ({
        page: page.name,
        name: b!.name,
        combo: b!.globalHotkey,
        report: hotkeyReports.find((r) => r.buttonId === b!.id)
      }))
  );

  return (
    <Modal
      title="Settings"
      onClose={onClose}
      wide
      footer={
        <>
          <Btn
            variant="danger"
            onClick={async () => {
              const okToReset = await window.tropdeck.dialog.confirm({
                title: 'Reset settings',
                message: 'Reset all settings to their defaults?',
                detail: 'Profiles, buttons and sounds are kept.',
                danger: true
              });
              if (okToReset) {
                save(defaultSettings());
                toast('success', 'Settings reset');
              }
            }}
          >
            Reset settings
          </Btn>
          <span className="spacer" />
          <Btn onClick={onClose}>Close</Btn>
          <Btn variant="primary" onClick={() => { save(settings); toast('success', 'Settings saved'); }}>
            Save settings
          </Btn>
        </>
      }
    >
      <Segmented
        value={tab}
        onChange={setTab}
        options={[
          { value: 'general', label: 'General' },
          { value: 'pad', label: 'Pad' },
          { value: 'obs', label: 'OBS' },
          { value: 'audio', label: 'Audio' },
          { value: 'hotkeys', label: 'Hotkeys' },
          { value: 'data', label: 'Data' }
        ]}
      />

      {tab === 'general' && (
        <div className="editor__form">
          <UpdateCard />
          <Toggle
            checked={settings.general.startWithOS}
            onChange={(v) => patch({ general: { ...settings.general, startWithOS: v } })}
            label="Start TropDeck when the computer starts"
            hint="Applies to the installed version."
          />
          <Toggle
            checked={settings.general.startMinimized}
            onChange={(v) => patch({ general: { ...settings.general, startMinimized: v } })}
            label="Start minimised"
          />
          <Toggle
            checked={settings.general.minimizeToTray}
            onChange={(v) => patch({ general: { ...settings.general, minimizeToTray: v } })}
            label="Minimise to the system tray"
          />
          <Toggle
            checked={settings.general.closeToTray}
            onChange={(v) => patch({ general: { ...settings.general, closeToTray: v } })}
            label="Keep running in the tray when the window is closed"
          />
          <Toggle
            checked={settings.general.confirmDeleteButton}
            onChange={(v) => patch({ general: { ...settings.general, confirmDeleteButton: v } })}
            label="Ask before deleting a button"
          />
          <Toggle
            checked={settings.general.confirmDangerousActions}
            onChange={(v) => patch({ general: { ...settings.general, confirmDangerousActions: v } })}
            label="Ask before running an imported profile for the first time"
          />
          <Toggle
            label="Get test versions"
            hint="Try new fixes before everyone else. Test versions can have bugs; turn this off to go back to normal updates with the next release."
            checked={settings.general.testVersions}
            onChange={(testVersions) => patch({ general: { ...settings.general, testVersions } })}
          />
          <BrowserSetting
            value={settings.general.browser}
            onChange={(browser) => patch({ general: { ...settings.general, browser } })}
          />
          <Field label="Accent colour">
            <input
              type="color"
              value={settings.general.accent}
              onChange={(e) => patch({ general: { ...settings.general, accent: e.target.value } })}
            />
          </Field>
        </div>
      )}

      {tab === 'pad' && <PadSettings settings={settings} save={save} />}

      {tab === 'obs' && (
        <div className="editor__form">
          <p className="notice">
            In OBS open Tools → WebSocket Server Settings, tick "Enable WebSocket server", and copy the port and
            password here.
          </p>
          <div className="row">
            <Field label="Host">
              <input
                value={settings.obs.host}
                onChange={(e) => patch({ obs: { ...settings.obs, host: e.target.value } })}
              />
            </Field>
            <Field label="Port">
              <input
                type="number"
                min={1}
                max={65535}
                value={settings.obs.port}
                onChange={(e) => patch({ obs: { ...settings.obs, port: Number(e.target.value) || 4455 } })}
              />
            </Field>
          </div>
          <Field label="Password" hint="Stored in your local configuration file and never written to the log.">
            <input
              type="password"
              value={settings.obs.password}
              onChange={(e) => patch({ obs: { ...settings.obs, password: e.target.value } })}
            />
          </Field>
          <Toggle
            checked={settings.obs.autoConnect}
            onChange={(v) => patch({ obs: { ...settings.obs, autoConnect: v } })}
            label="Connect when TropDeck starts"
          />
          <Toggle
            checked={settings.obs.autoReconnect}
            onChange={(v) => patch({ obs: { ...settings.obs, autoReconnect: v } })}
            label="Reconnect automatically if OBS closes"
          />

          <div className="row row--tight">
            <Btn
              variant="primary"
              disabled={testing}
              onClick={async () => {
                setTesting(true);
                save(settings);
                const result = await window.tropdeck.obs.test(settings.obs);
                setTesting(false);
                if (result.ok) toast('success', 'OBS connected', result.data);
                else toast('error', 'OBS did not connect', result.error);
              }}
            >
              {testing ? 'Testing…' : 'Test connection'}
            </Btn>
            <Btn onClick={() => void window.tropdeck.obs.disconnect()}>Disconnect</Btn>
            <Btn onClick={() => void window.tropdeck.obs.refresh()}>Reload scenes</Btn>
          </div>

          <p className="muted">
            Status: {obs.message}
            {obs.scenes.length > 0 && ` — ${obs.scenes.length} scenes, ${obs.inputs.length} sources`}
          </p>
        </div>
      )}

      {tab === 'audio' && (
        <div className="editor__form">
          <Field label="Output device" hint="Pick a virtual cable here to send sounds into your stream.">
            <select
              value={settings.audio.outputDeviceId}
              onChange={(e) => patch({ audio: { ...settings.audio, outputDeviceId: e.target.value } })}
            >
              <option value="default">System default</option>
              {devices.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.label}
                </option>
              ))}
            </select>
          </Field>
          <Field label={`Default volume — ${Math.round(settings.audio.defaultVolume * 100)}%`}>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={settings.audio.defaultVolume}
              onChange={(e) => patch({ audio: { ...settings.audio, defaultVolume: Number(e.target.value) } })}
            />
          </Field>
          <Field label="Most sounds at once" hint="The oldest sound stops when the limit is reached.">
            <input
              type="number"
              min={1}
              max={32}
              value={settings.audio.maxSimultaneous}
              onChange={(e) =>
                patch({ audio: { ...settings.audio, maxSimultaneous: Math.max(1, Number(e.target.value) || 1) } })
              }
            />
          </Field>
          <Toggle
            checked={settings.audio.stopPreviousOnPlay}
            onChange={(v) => patch({ audio: { ...settings.audio, stopPreviousOnPlay: v } })}
            label="Stop whatever is playing before starting a new sound"
          />
          <Btn onClick={() => audioEngine.stopAll()}>Stop all sounds now</Btn>
        </div>
      )}

      {tab === 'hotkeys' && (
        <div className="editor__form">
          <p className="muted">
            Global shortcuts are set on each button, under Behaviour. This list shows what is registered for the
            profile "{profile.name}".
          </p>
          {hotkeyRows.length === 0 ? (
            <p className="muted">No global shortcuts in this profile yet.</p>
          ) : (
            <table className="table">
              <thead>
                <tr>
                  <th>Button</th>
                  <th>Page</th>
                  <th>Shortcut</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {hotkeyRows.map((row, i) => (
                  <tr key={`${row.name}-${i}`}>
                    <td>{row.name}</td>
                    <td className="muted">{row.page}</td>
                    <td>
                      <code>{row.combo}</code>
                    </td>
                    <td className={row.report && !row.report.ok ? 'is-error' : 'is-ok'}>
                      {row.report ? (row.report.ok ? 'Active' : row.report.reason) : 'Waiting'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'data' && (
        <div className="editor__form">
          <Field label="Where your configuration is stored">
            <div className="row row--tight">
              <input readOnly value={storageDir} />
              <Btn onClick={() => void window.tropdeck.data.openStorageDir()}>Open folder</Btn>
            </div>
          </Field>

          <div className="row row--tight">
            <Btn
              onClick={async () => {
                const result = await window.tropdeck.data.backup('manual');
                if (result.ok) {
                  toast('success', 'Backup created');
                  setBackups(await window.tropdeck.data.listBackups());
                } else toast('error', 'Backup failed', result.error);
              }}
            >
              Back up now
            </Btn>
            <Btn
              onClick={async () => {
                const result = await window.tropdeck.data.exportAll();
                if (result.ok) toast('success', 'Everything exported', result.data);
                else if (result.error !== 'Export cancelled.') toast('error', 'Export failed', result.error);
              }}
            >
              Export everything…
            </Btn>
            <Btn onClick={() => setPanel('logs', true)}>View log</Btn>
          </div>

          <Field label="Restore a backup" hint="This replaces your current profiles, sounds and settings.">
            <div className="row row--tight">
              <select id="backup-select" defaultValue="">
                <option value="">— pick a backup —</option>
                {backups.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
              <Btn
                onClick={async () => {
                  const select = document.getElementById('backup-select') as HTMLSelectElement | null;
                  const file = select?.value;
                  if (!file) {
                    toast('error', 'Pick a backup first');
                    return;
                  }
                  const okToRestore = await window.tropdeck.dialog.confirm({
                    title: 'Restore backup',
                    message: `Restore "${file}"?`,
                    detail: 'Your current configuration is replaced.',
                    danger: true
                  });
                  if (!okToRestore) return;
                  const result = await window.tropdeck.data.restore(file);
                  if (result.ok && result.data) {
                    dispatch({ kind: 'replaceAll', data: result.data });
                    toast('success', 'Backup restored');
                    onClose();
                  } else toast('error', 'Restore failed', result.error);
                }}
              >
                Restore
              </Btn>
            </div>
          </Field>
        </div>
      )}
    </Modal>
  );
}

function BrowserSetting({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const browsers = withSaved(useBrowsers(), value);
  if (browsers.length === 0) return null;
  return (
    <Field label="Open websites with" hint="Used by Open URL buttons. A button can also pick its own browser.">
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="">Windows default browser</option>
        {browsers.map((b) => (
          <option key={b.path} value={b.path}>
            {b.name}
          </option>
        ))}
      </select>
    </Field>
  );
}
