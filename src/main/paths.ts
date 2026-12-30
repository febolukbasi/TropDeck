import { app } from 'electron';
import { join } from 'node:path';
import { mkdirSync } from 'node:fs';

/** All user data lives under the OS app-data folder, never next to the executable. */
export function userDir(): string {
  const dir = app.getPath('userData');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function dataFile(): string {
  return join(userDir(), 'tropdeck-data.json');
}

export function backupDir(): string {
  const dir = join(userDir(), 'backups');
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function logFile(): string {
  const dir = join(userDir(), 'logs');
  mkdirSync(dir, { recursive: true });
  return join(dir, 'tropdeck.log');
}

export function logDir(): string {
  const dir = join(userDir(), 'logs');
  mkdirSync(dir, { recursive: true });
  return dir;
}
