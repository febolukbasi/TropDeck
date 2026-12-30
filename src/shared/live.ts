import { DeckButton, ObsState } from './types';

/**
 * Whether a button's OBS state is "on" right now, worked out from its first OBS step:
 * a scene button lights up while that scene is live, a mute button while the input is
 * muted, a stream or record button while that output runs. No setup needed.
 */
export function liveState(button: DeckButton, obs: ObsState): { on: boolean; label: string } | null {
  if (obs.status !== 'connected') return null;
  const step = button.actions.find((a) => a.enabled && a.type === 'obs');
  if (!step) return null;
  const c = step.config as { command: string; sceneName?: string; inputName?: string };
  switch (c.command) {
    case 'setScene':
      return c.sceneName ? { on: obs.currentScene === c.sceneName, label: 'On air' } : null;
    case 'toggleStream':
    case 'startStream':
    case 'stopStream':
      return { on: obs.streaming, label: 'Live' };
    case 'toggleRecord':
    case 'startRecord':
    case 'stopRecord':
      return { on: obs.recording, label: obs.recordPaused ? 'Paused' : 'Rec' };
    case 'toggleInputMute':
    case 'setInputMute':
      return c.inputName ? { on: obs.mutedInputs.includes(c.inputName), label: 'Muted' } : null;
    default:
      return null;
  }
}
