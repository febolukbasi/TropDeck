import { globalShortcut } from 'electron';
import { HotkeyReport, Profile } from '../shared/types';
import { toAccelerator } from './system';
import { logger } from './logger';

type Trigger = (buttonId: string) => void;

class HotkeyManager {
  private registered: string[] = [];
  private reports: HotkeyReport[] = [];
  private trigger: Trigger = () => undefined;

  onTrigger(fn: Trigger) {
    this.trigger = fn;
  }

  getReports(): HotkeyReport[] {
    return this.reports;
  }

  /** Re-registers every hotkey in the active profile. Safe to call repeatedly. */
  apply(profile: Profile | undefined): HotkeyReport[] {
    this.unregisterAll();
    this.reports = [];
    if (!profile) return this.reports;

    const taken = new Map<string, string>(); // accelerator -> button name

    for (const page of profile.pages) {
      for (const button of page.slots) {
        if (!button || !button.globalHotkey.trim() || !button.enabled) continue;
        let accelerator = '';
        try {
          accelerator = toAccelerator(button.globalHotkey);
        } catch (err) {
          this.reports.push({
            buttonId: button.id,
            accelerator: button.globalHotkey,
            ok: false,
            reason: err instanceof Error ? err.message : 'The shortcut could not be read.'
          });
          continue;
        }

        if (taken.has(accelerator)) {
          this.reports.push({
            buttonId: button.id,
            accelerator,
            ok: false,
            reason: `This shortcut is already assigned to "${taken.get(accelerator)}".`
          });
          continue;
        }

        try {
          const ok = globalShortcut.register(accelerator, () => this.trigger(button.id));
          if (!ok) {
            this.reports.push({
              buttonId: button.id,
              accelerator,
              ok: false,
              reason: 'Another program on this computer already uses this shortcut.'
            });
            continue;
          }
          this.registered.push(accelerator);
          taken.set(accelerator, button.name);
          this.reports.push({ buttonId: button.id, accelerator, ok: true });
        } catch (err) {
          this.reports.push({
            buttonId: button.id,
            accelerator,
            ok: false,
            reason: err instanceof Error ? err.message : 'Registration failed.'
          });
        }
      }
    }

    const failed = this.reports.filter((r) => !r.ok);
    logger.info(
      'hotkeys',
      `Registered ${this.registered.length} global hotkeys, ${failed.length} failed.`
    );
    for (const f of failed) logger.warn('hotkeys', `${f.accelerator}: ${f.reason}`);
    return this.reports;
  }

  unregisterAll() {
    for (const accelerator of this.registered) {
      try {
        globalShortcut.unregister(accelerator);
      } catch {
        /* ignore */
      }
    }
    this.registered = [];
  }
}

export const hotkeyManager = new HotkeyManager();
