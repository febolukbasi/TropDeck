import { readFile, writeFile, rename, copyFile, readdir, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { AppData } from '../shared/types';
import { defaultData } from '../shared/defaults';
import { sanitizeAppData } from '../shared/validate';
import { backupDir, dataFile } from './paths';
import { logger } from './logger';

const MAX_BACKUPS = 10;

/**
 * Storage is a single JSON document written atomically (temp file + rename) with
 * rolling backups. This is deliberately chosen over SQLite: the whole config is a
 * few hundred kilobytes, it is read once at boot, and a native module would force
 * every user to have build tools installed to compile the app.
 */
class Store {
  private data: AppData = defaultData();
  private queue: Promise<void> = Promise.resolve();
  private loaded = false;

  async load(): Promise<AppData> {
    const file = dataFile();
    try {
      const raw = await readFile(file, 'utf8');
      this.data = sanitizeAppData(JSON.parse(raw));
      logger.info('store', `Loaded configuration from ${file}`);
    } catch (err: unknown) {
      const code = (err as NodeJS.ErrnoException)?.code;
      if (code === 'ENOENT') {
        this.data = defaultData();
        logger.info('store', 'No configuration found, creating a fresh one.');
        await this.persist();
      } else {
        logger.error('store', `Configuration unreadable (${String(err)}). Trying newest backup.`);
        const restored = await this.restoreNewestBackup();
        if (!restored) {
          this.data = defaultData();
          await this.backupCorruptFile();
          await this.persist();
        }
      }
    }
    this.loaded = true;
    return this.data;
  }

  get(): AppData {
    return this.data;
  }

  isLoaded(): boolean {
    return this.loaded;
  }

  /** Replaces the whole document. Renderer owns state; main owns durability. */
  async save(next: AppData): Promise<void> {
    this.data = sanitizeAppData(next);
    await this.persist();
  }

  private persist(): Promise<void> {
    this.queue = this.queue
      .then(async () => {
        const file = dataFile();
        const tmp = `${file}.tmp`;
        const payload = JSON.stringify(this.data, null, 2);
        await writeFile(tmp, payload, 'utf8');
        await rename(tmp, file);
      })
      .catch((err) => {
        logger.error('store', `Could not write configuration: ${String(err)}`);
      });
    return this.queue;
  }

  async backup(label = 'manual'): Promise<string> {
    await this.queue;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const target = join(backupDir(), `tropdeck-${label}-${stamp}.json`);
    await writeFile(target, JSON.stringify(this.data, null, 2), 'utf8');
    await this.trimBackups();
    logger.info('store', `Backup written to ${target}`);
    return target;
  }

  async listBackups(): Promise<string[]> {
    const files = await readdir(backupDir()).catch(() => [] as string[]);
    return files.filter((f) => f.endsWith('.json')).sort().reverse();
  }

  async restore(fileName: string): Promise<AppData> {
    const source = join(backupDir(), fileName.replace(/[\\/]/g, ''));
    const raw = await readFile(source, 'utf8');
    this.data = sanitizeAppData(JSON.parse(raw));
    await this.persist();
    logger.info('store', `Restored configuration from ${fileName}`);
    return this.data;
  }

  private async trimBackups() {
    const files = await this.listBackups();
    for (const stale of files.slice(MAX_BACKUPS)) {
      await unlink(join(backupDir(), stale)).catch(() => undefined);
    }
  }

  private async restoreNewestBackup(): Promise<boolean> {
    const files = await this.listBackups();
    for (const file of files) {
      try {
        const raw = await readFile(join(backupDir(), file), 'utf8');
        this.data = sanitizeAppData(JSON.parse(raw));
        await this.persist();
        logger.warn('store', `Recovered configuration from backup ${file}`);
        return true;
      } catch {
        continue;
      }
    }
    return false;
  }

  private async backupCorruptFile() {
    const file = dataFile();
    const target = join(backupDir(), `corrupt-${Date.now()}.json`);
    await copyFile(file, target).catch(() => undefined);
    logger.warn('store', `Unreadable configuration copied to ${target}`);
  }
}

export const store = new Store();
