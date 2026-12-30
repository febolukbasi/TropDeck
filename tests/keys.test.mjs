import test from 'node:test';
import assert from 'node:assert/strict';
import { comboToSendKeys, escapeSendKeys, parseCombo, splitArgs, toAccelerator } from './.build/bundle.mjs';

test('shortcuts are split into modifiers and a main key', () => {
  assert.deepEqual(parseCombo('Ctrl+Shift+M'), { modifiers: ['ctrl', 'shift'], key: 'M' });
  assert.deepEqual(parseCombo('F13'), { modifiers: [], key: 'F13' });
  assert.deepEqual(parseCombo('Alt+Tab'), { modifiers: ['alt'], key: 'Tab' });
  assert.deepEqual(parseCombo('  ctrl + c  '), { modifiers: ['ctrl'], key: 'c' });
});

test('malformed shortcuts raise a message instead of crashing', () => {
  assert.throws(() => parseCombo(''), /empty/);
  assert.throws(() => parseCombo('Ctrl+'), /needs a key/);
  assert.throws(() => parseCombo('Ctrl'), /needs a key/);
  assert.throws(() => parseCombo('Ctrl+A+B'), /more than one main key/);
});

test('shortcuts convert to Electron accelerators', () => {
  assert.equal(toAccelerator('Ctrl+Shift+M'), 'Control+Shift+M');
  assert.equal(toAccelerator('Ctrl+Alt+1'), 'Control+Alt+1');
  assert.equal(toAccelerator('F13'), 'F13');
  assert.equal(toAccelerator('Alt+Tab'), 'Alt+Tab');
  assert.equal(toAccelerator('Ctrl+Enter'), 'Control+Return');
  assert.equal(toAccelerator('Shift+PageUp'), 'Shift+PageUp');
});

test('shortcuts convert to Windows SendKeys strings', () => {
  assert.equal(comboToSendKeys('Ctrl+Shift+M'), '^+m');
  assert.equal(comboToSendKeys('Ctrl+C'), '^c');
  assert.equal(comboToSendKeys('Alt+Tab'), '%{TAB}');
  assert.equal(comboToSendKeys('F13'), '{F13}');
  assert.equal(comboToSendKeys('Enter'), '{ENTER}');
});

test('an unknown key name is refused rather than sent as gibberish', () => {
  assert.throws(() => comboToSendKeys('Ctrl+Frobnicate'), /does not know the key/);
});

test('SendKeys control characters are escaped when typing text', () => {
  assert.equal(escapeSendKeys('50% + 50%'), '50{%} {+} 50{%}');
  assert.equal(escapeSendKeys('hello'), 'hello');
  assert.equal(escapeSendKeys('a^b~c'), 'a{^}b{~}c');
});

test('launch arguments keep quoted groups together', () => {
  assert.deepEqual(splitArgs('--fullscreen --map "de dust"'), ['--fullscreen', '--map', 'de dust']);
  assert.deepEqual(splitArgs(''), []);
  assert.deepEqual(splitArgs('   '), []);
  assert.deepEqual(splitArgs("'single quoted' plain"), ['single quoted', 'plain']);
});
