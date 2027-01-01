import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildProfileExport,
  createButton,
  createProfile,
  defaultData,
  isSafeUrl,
  parseProfileImport,
  reducer,
  sanitizeAction,
  sanitizeAppData,
  sanitizeButton,
  summarizeProfileRisk,
  MAX_DELAY_MS
} from './.build/bundle.mjs';

test('a profile survives an export and import round trip', () => {
  const profile = createProfile('Streaming');
  const button = createButton({ name: 'BRB' });
  button.actions.push({
    id: 'a1',
    type: 'obs',
    enabled: true,
    delayBeforeMs: 0,
    delayAfterMs: 0,
    continueOnError: false,
    config: { command: 'setScene', sceneName: 'BRB' }
  });
  profile.pages[0].slots[0] = button;

  const text = JSON.stringify(buildProfileExport(profile));
  const imported = parseProfileImport(text);

  assert.equal(imported.name, 'Streaming');
  assert.equal(imported.pages[0].slots[0].name, 'BRB');
  assert.equal(imported.pages[0].slots[0].actions[0].config.sceneName, 'BRB');
  assert.notEqual(imported.id, profile.id, 'an imported profile gets a new id so it cannot overwrite another');
});

test('invalid import files are rejected with a readable reason', () => {
  assert.throws(() => parseProfileImport('this is not json'), /not valid JSON/);
  assert.throws(() => parseProfileImport('{"hello":"world"}'), /not a TropDeck profile/);
  assert.throws(
    () => parseProfileImport(JSON.stringify({ format: 'tropdeck-profile', version: 99, profile: {} })),
    /newer version/
  );
  assert.throws(
    () => parseProfileImport(JSON.stringify({ format: 'tropdeck-profile', version: 1, profile: { pages: [] } })),
    /missing a name/
  );
});

test('a failed import leaves existing profiles untouched', () => {
  const data = defaultData();
  const before = JSON.stringify(data);
  try {
    parseProfileImport('{"format":"tropdeck-profile","version":1,"profile":null}');
  } catch {
    /* expected */
  }
  assert.equal(JSON.stringify(data), before);
});

test('importing a profile with a name already in use does not overwrite it', () => {
  let data = defaultData();
  const existing = data.profiles[0];
  const incoming = createProfile(existing.name);
  data = reducer(data, { kind: 'importProfile', profile: incoming });

  assert.equal(data.profiles.length, 2);
  assert.equal(data.profiles[0].name, existing.name);
  assert.equal(data.profiles[1].name, `${existing.name} (2)`);
});

test('an import summary lists what the profile will be allowed to do', () => {
  const profile = createProfile('Risky');
  const button = createButton({ name: 'Danger' });
  button.actions.push(
    { id: 'a', type: 'launch', enabled: true, delayBeforeMs: 0, delayAfterMs: 0, continueOnError: false, config: { target: 'x' } },
    { id: 'b', type: 'launch', enabled: true, delayBeforeMs: 0, delayAfterMs: 0, continueOnError: false, config: { target: 'y' } },
    { id: 'c', type: 'delay', enabled: true, delayBeforeMs: 0, delayAfterMs: 0, continueOnError: false, config: { ms: 10 } }
  );
  profile.pages[0].slots[0] = button;

  const risk = summarizeProfileRisk(profile);
  assert.deepEqual(
    risk.sort((a, b) => a.type.localeCompare(b.type)),
    [
      { type: 'delay', count: 1 },
      { type: 'launch', count: 2 }
    ]
  );
});

test('a corrupted configuration file is repaired instead of thrown away', () => {
  const broken = {
    version: 1,
    activeProfileId: 'missing-profile',
    profiles: [
      { name: 'Good', pages: [{ name: 'Main', rows: 2, cols: 2, slots: [null, { name: 'Keep me' }, null, null] }] },
      { pages: [] },
      'not even an object'
    ],
    sounds: [{ name: 'no path' }, { path: '/tmp/ok.mp3' }],
    settings: { obs: { port: 'not a number' } }
  };

  const repaired = sanitizeAppData(broken);
  assert.equal(repaired.profiles.length, 1, 'unreadable profiles are dropped, readable ones are kept');
  assert.equal(repaired.profiles[0].name, 'Good');
  assert.equal(repaired.profiles[0].pages[0].slots[1].name, 'Keep me');
  assert.equal(repaired.activeProfileId, repaired.profiles[0].id, 'a dangling active id is repointed');
  assert.equal(repaired.sounds.length, 1, 'a sound with no file path is dropped');
  assert.equal(repaired.settings.obs.port, 4455, 'a nonsense port falls back to the default');
});

test('sanitising rubbish still returns a usable app', () => {
  for (const input of [null, undefined, 42, 'text', [], {}]) {
    const data = sanitizeAppData(input);
    assert.ok(data.profiles.length >= 1);
    assert.ok(data.profiles.some((p) => p.id === data.activeProfileId));
  }
});

test('unreasonable delays are clamped so a typo cannot freeze a macro', () => {
  const action = sanitizeAction({
    type: 'delay',
    config: { ms: 999_999_999 },
    delayBeforeMs: -50,
    delayAfterMs: Number.POSITIVE_INFINITY
  });
  assert.equal(action.config.ms, MAX_DELAY_MS);
  assert.equal(action.delayBeforeMs, 0);
  assert.equal(action.delayAfterMs, 0);
});

test('unknown action types are removed rather than kept as landmines', () => {
  assert.equal(sanitizeAction({ type: 'format-hard-drive', config: {} }), null);
  const button = sanitizeButton({
    name: 'Mixed',
    actions: [{ type: 'delay', config: { ms: 10 } }, { type: 'evil', config: {} }]
  });
  assert.equal(button.actions.length, 1);
  assert.equal(button.actions[0].type, 'delay');
});

test('a button with no actions is still valid', () => {
  const button = sanitizeButton({ name: 'Empty' });
  assert.equal(button.actions.length, 0);
  assert.equal(button.name, 'Empty');
});

test('colours and volumes outside the allowed range are corrected', () => {
  const button = sanitizeButton({ name: 'Odd', bgColor: 'javascript:alert(1)', textColor: '#fff' });
  assert.match(button.bgColor, /^#[0-9a-f]{3,8}$/i, 'a bad colour falls back to the default');
  assert.equal(button.textColor, '#fff');

  const sound = sanitizeAction({ type: 'sound', config: { volume: 40 } });
  assert.equal(sound.config.volume, 1);
});

test('only safe URL schemes are allowed through', () => {
  for (const good of ['https://twitch.tv/x', 'http://localhost:3000', 'mailto:me@example.com', 'obs://x']) {
    assert.ok(isSafeUrl(good), `${good} should be allowed`);
  }
  for (const bad of ['javascript:alert(1)', 'file:///C:/Windows/System32', 'data:text/html,<script>', 'vbscript:x', '', 'not a url']) {
    assert.equal(isSafeUrl(bad), false, `${bad} should be blocked`);
  }
});

test('1.1.1 settings: idle dimming and last seen version are kept and clamped', () => {
  const ok = sanitizeAppData({ ...defaultData(), settings: { ...defaultData().settings,
    hardware: { ...defaultData().settings.hardware, idleDimMinutes: 30 },
    ui: { ...defaultData().settings.ui, lastSeenVersion: '1.1.0' } } });
  assert.equal(ok.settings.hardware.idleDimMinutes, 30);
  assert.equal(ok.settings.ui.lastSeenVersion, '1.1.0');
  const bad = sanitizeAppData({ ...defaultData(), settings: { ...defaultData().settings,
    hardware: { ...defaultData().settings.hardware, idleDimMinutes: 9999, rotation: 45 } } });
  assert.equal(bad.settings.hardware.idleDimMinutes, 120);
  assert.equal(bad.settings.hardware.rotation, 90);
  const old = sanitizeAppData({ ...defaultData(), settings: { ...defaultData().settings,
    hardware: { enabled: true }, ui: {} } });
  assert.equal(old.settings.hardware.idleDimMinutes, 10);
  assert.equal(old.settings.ui.lastSeenVersion, '');
});

test('test versions setting: off by default, kept when on', () => {
  assert.equal(defaultData().settings.general.testVersions, false);
  const s = sanitizeAppData({ ...defaultData(), settings: { ...defaultData().settings, general: { ...defaultData().settings.general, testVersions: true } } });
  assert.equal(s.settings.general.testVersions, true);
  assert.equal(sanitizeAppData({ settings: { general: {} } }).settings.general.testVersions, false);
});
