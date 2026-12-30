import test from 'node:test';
import assert from 'node:assert/strict';
import { APPS_FOLDER, appIdOf, processGuess, sanitizeAction, describeAction } from './.build/bundle.mjs';

test('Start-menu / Store app targets are recognised and checked', () => {
  assert.equal(APPS_FOLDER, 'shell:AppsFolder\\');
  assert.equal(appIdOf('shell:AppsFolder\\Claude_pzs8sxrjxfjjc!Claude'), 'Claude_pzs8sxrjxfjjc!Claude');
  assert.equal(appIdOf('SHELL:APPSFOLDER\\Microsoft.WindowsCalculator_8wekyb3d8bbwe!App'), 'Microsoft.WindowsCalculator_8wekyb3d8bbwe!App');
  assert.equal(appIdOf('shell:AppsFolder\\{6D809377-6AF0-444B-8957-A3773F02200E}\\Notepad++\\notepad++.exe'), '{6D809377-6AF0-444B-8957-A3773F02200E}\\Notepad++\\notepad++.exe');
  assert.equal(appIdOf('C:\\Games\\game.exe'), null);
  assert.equal(appIdOf('shell:AppsFolder\\'), null);
  assert.equal(appIdOf('shell:AppsFolder\\x" & calc'), null);
  assert.equal(appIdOf('shell:AppsFolder\\a\nb'), null);
});

test('process name guess for bringing an app to the front', () => {
  assert.equal(processGuess('Claude'), 'Claude');
  assert.equal(processGuess('Visual Studio Code'), 'Visual');
  assert.equal(processGuess('  '), null);
});

test('a picked Store app survives a reload and is described by its name', () => {
  const a = sanitizeAction({ type: 'launch', config: { target: 'shell:AppsFolder\\Claude_pzs8sxrjxfjjc!Claude', appName: 'Claude' } });
  assert.equal(a.config.target, 'shell:AppsFolder\\Claude_pzs8sxrjxfjjc!Claude');
  assert.equal(a.config.appName, 'Claude');
  assert.equal(describeAction(a, []), 'Open Claude');
  const old = sanitizeAction({ type: 'launch', config: { target: 'C:\\x\\obs64.exe' } });
  assert.equal(old.config.appName, '');
  assert.equal(describeAction(old, []), 'Open obs64.exe');
});
