import { appendFile, stat, rename } from 'node:fs/promises';
import { EventEmitter } from 'node:events';
import { LogEntry } from '../shared/types';
import { logFile } from './paths';

const MAX_MEMORY = 500;
const MAX_FILE_BYTES = 2 * 1024 * 1024;

const SECRET_KEYS = /("?(password|pass|secret|token|auth)"?\s*[:=]\s*)("[^"]*"|\S+)/gi;

/** Passwords must never reach the log file or the log viewer. */
export function redact(input: string): string {
  return input.replace(SECRET_KEYS, '$1"***"');
}

class Logger extends EventEmitter {
  private buffer: LogEntry[] = [];
  private writing = Promise.resolve();

  get entries(): LogEntry[] {
    return this.buffer;
  }

  info(scope: string, message: string) {
    this.push('info', scope, message);
  }

  warn(scope: string, message: string) {
    this.push('warn', scope, message);
  }

  error(scope: string, message: unknown) {
    const text = message instanceof Error ? `${message.message}` : String(message);
    this.push('error', scope, text);
  }

  private push(level: LogEntry['level'], scope: string, message: string) {
    const entry: LogEntry = { ts: Date.now(), level, scope, message: redact(message) };
    this.buffer.push(entry);
    if (this.buffer.length > MAX_MEMORY) this.buffer.splice(0, this.buffer.length - MAX_MEMORY);
    this.emit('entry', entry);
    // eslint-disable-next-line no-console
    console[level === 'error' ? 'error' : 'log'](`[${scope}] ${entry.message}`);
    this.writeToDisk(entry);
  }

  private writeToDisk(entry: LogEntry) {
    this.writing = this.writing
      .then(async () => {
        const file = logFile();
        try {
          const info = await stat(file).catch(() => null);
          if (info && info.size > MAX_FILE_BYTES) {
            await rename(file, `${file}.1`).catch(() => undefined);
          }
          const line = `${new Date(entry.ts).toISOString()} ${entry.level.toUpperCase()} [${entry.scope}] ${entry.message}\n`;
          await appendFile(file, line, 'utf8');
        } catch {
          /* logging must never break the app */
        }
      })
      .catch(() => undefined);
  }
}

export const logger = new Logger();
