import test from 'node:test';
import assert from 'node:assert/strict';
import { mediaScript, mediaPresses, MEDIA_VK, sanitizeAction, sanitizeSettings, createAction } from './.build/bundle.mjs';

test('media keys: only volume repeats, clamped to 1..50 presses', () => {
  assert.equal(mediaPresses('playPause', 9), 1);
  assert.equal(mediaPresses('volumeUp', 5), 5);
  assert.equal(mediaPresses('volumeDown', 0), 1);
  assert.equal(mediaPresses('volumeUp', 999), 50);
});

test('media keys: script presses the right virtual key with the extended-key flag', () => {
  const s = mediaScript('next');
  assert.match(s, new RegExp(`keybd_event\\(${MEDIA_VK.next}, 0, 1,`));
  assert.match(s, new RegExp(`keybd_event\\(${MEDIA_VK.next}, 0, 3,`));
  assert.match(mediaScript('volumeUp', 4), /\$i -lt 4/);
  assert.throws(() => mediaScript('explode'));
});

test('media action: unknown commands and wild step counts are repaired', () => {
  const a = sanitizeAction({ type: 'media', config: { command: 'rm -rf', steps: 900 } });
  assert.equal(a.config.command, 'playPause');
  assert.equal(a.config.steps, 25);
  const b = sanitizeAction({ type: 'media', config: { command: 'volumeDown', steps: 4 } });
  assert.equal(b.config.command, 'volumeDown');
  assert.equal(b.config.steps, 4);
  assert.equal(createAction('media').config.command, 'playPause');
});

test('browser choice: only an .exe path, the default token (buttons only) or empty is kept', () => {
  const url = (browser) => sanitizeAction({ type: 'url', config: { url: 'https://twitch.tv', browser } }).config.browser;
  assert.equal(url('C:\\Program Files\\Opera\\launcher.exe'), 'C:\\Program Files\\Opera\\launcher.exe');
  assert.equal(url('::default'), '::default');
  assert.equal(url('C:\\evil.bat'), '');
  assert.equal(url(42), '');
  assert.equal(sanitizeAction({ type: 'url', config: { url: 'https://x.y' } }).config.browser, '');
  const g = (browser) => sanitizeSettings({ general: { browser } }).general.browser;
  assert.equal(g('C:\\Chrome\\chrome.exe'), 'C:\\Chrome\\chrome.exe');
  assert.equal(g('::default'), '');
  assert.equal(g('notepad'), '');
});
