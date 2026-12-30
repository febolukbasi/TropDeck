import { DeckButton } from '@shared/types';
import { RunContext, actionRegistry, sleep } from './registry';

export interface RunState {
  buttonId: string;
  step: number;
  total: number;
  label: string;
}

export interface RunReport {
  ok: boolean;
  cancelled: boolean;
  errors: string[];
}

type Listener = (running: RunState[]) => void;

interface Job {
  state: RunState;
  signal: { cancelled: boolean };
}

/**
 * Runs a button's action list in order. Never throws: a failing action is reported
 * and, depending on the button's setting, either stops the macro or is skipped.
 */
export class MacroExecutor {
  private jobs = new Map<string, Job>();
  private listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    listener(this.list());
    return () => this.listeners.delete(listener);
  }

  list(): RunState[] {
    return [...this.jobs.values()].map((j) => ({ ...j.state }));
  }

  isRunning(buttonId: string): boolean {
    return this.jobs.has(buttonId);
  }

  private emit() {
    const snapshot = this.list();
    for (const l of this.listeners) l(snapshot);
  }

  stop(buttonId: string) {
    const job = this.jobs.get(buttonId);
    if (job) job.signal.cancelled = true;
  }

  stopAll() {
    for (const job of this.jobs.values()) job.signal.cancelled = true;
  }

  async run(button: DeckButton, ctx: Omit<RunContext, 'signal'>): Promise<RunReport> {
    if (!button.enabled) {
      return { ok: false, cancelled: false, errors: [`"${button.name}" is turned off.`] };
    }
    if (button.preventDoubleRun && this.jobs.has(button.id)) {
      return { ok: false, cancelled: false, errors: [`"${button.name}" is already running.`] };
    }
    const enabledActions = button.actions.filter((a) => a.enabled);
    if (enabledActions.length === 0) {
      return { ok: false, cancelled: false, errors: [`"${button.name}" has no actions yet.`] };
    }

    const signal = { cancelled: false };
    const job: Job = {
      state: { buttonId: button.id, step: 0, total: enabledActions.length, label: '' },
      signal
    };
    this.jobs.set(button.id, job);
    this.emit();

    const errors: string[] = [];
    const runCtx: RunContext = { ...ctx, signal };

    try {
      for (let i = 0; i < enabledActions.length; i++) {
        if (signal.cancelled) break;
        const action = enabledActions[i];
        const handler = actionRegistry.get(action.type);
        job.state.step = i + 1;
        job.state.label = handler?.label ?? action.type;
        this.emit();

        if (!handler) {
          errors.push(`Step ${i + 1}: this action type is not supported in this version.`);
          if (button.stopOnError && !action.continueOnError) break;
          continue;
        }

        try {
          if (action.delayBeforeMs > 0) await sleep(action.delayBeforeMs, signal);
          if (signal.cancelled) break;
          await handler.run(action, runCtx);
          if (action.delayAfterMs > 0) await sleep(action.delayAfterMs, signal);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          errors.push(`Step ${i + 1} (${handler.label}): ${message}`);
          void window.tropdeck.logs.write(
            'error',
            'macro',
            `${button.name} step ${i + 1} (${action.type}) failed: ${message}`
          );
          if (button.stopOnError && !action.continueOnError) break;
        }
      }
    } finally {
      this.jobs.delete(button.id);
      this.emit();
    }

    return { ok: errors.length === 0 && !signal.cancelled, cancelled: signal.cancelled, errors };
  }
}

export const macroExecutor = new MacroExecutor();
