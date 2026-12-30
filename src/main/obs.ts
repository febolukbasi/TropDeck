import { EventEmitter } from 'node:events';
import OBSWebSocket from 'obs-websocket-js';
import { ActionConfigMap, ObsSettings, ObsState } from '../shared/types';
import { logger } from './logger';

const RECONNECT_STEPS = [2000, 4000, 8000, 15000, 30000];

function emptyState(): ObsState {
  return {
    status: 'disconnected',
    message: 'Not connected',
    scenes: [],
    currentScene: null,
    inputs: [],
    sceneItems: {},
    streaming: false,
    recording: false,
    recordPaused: false,
    transitions: [],
    mutedInputs: []
  };
}

export class ObsManager extends EventEmitter {
  private obs = new OBSWebSocket();
  private settings: ObsSettings | null = null;
  private state: ObsState = emptyState();
  private reconnectTimer: NodeJS.Timeout | null = null;
  private attempt = 0;
  private wantConnection = false;
  private connecting = false;

  constructor() {
    super();
    this.obs.on('ConnectionClosed', (err) => {
      if (this.state.status === 'connected') {
        logger.warn('obs', `Connection closed: ${err?.message ?? 'no reason given'}`);
      }
      this.setState({ ...emptyState(), status: 'disconnected', message: 'Not connected' });
      this.scheduleReconnect();
    });
    this.obs.on('CurrentProgramSceneChanged', ({ sceneName }) => {
      this.setState({ ...this.state, currentScene: sceneName });
    });
    this.obs.on('SceneListChanged', () => void this.refresh());
    this.obs.on('InputCreated', () => void this.refresh());
    this.obs.on('InputRemoved', () => void this.refresh());
    this.obs.on('StreamStateChanged', ({ outputActive }) =>
      this.setState({ ...this.state, streaming: outputActive })
    );
    this.obs.on('RecordStateChanged', ({ outputActive }) =>
      this.setState({ ...this.state, recording: outputActive })
    );
    // Keeps mute buttons lit correctly even when you mute from OBS itself.
    this.obs.on('InputMuteStateChanged', ({ inputName, inputMuted }) => {
      const others = this.state.mutedInputs.filter((n) => n !== inputName);
      this.setState({ ...this.state, mutedInputs: inputMuted ? [...others, inputName] : others });
    });
  }

  getState(): ObsState {
    return this.state;
  }

  configure(settings: ObsSettings) {
    const changed =
      !this.settings ||
      this.settings.host !== settings.host ||
      this.settings.port !== settings.port ||
      this.settings.password !== settings.password;
    this.settings = settings;
    if (changed && this.wantConnection) void this.connect();
  }

  async connect(settings?: ObsSettings): Promise<ObsState> {
    if (settings) this.settings = settings;
    if (!this.settings) return this.state;
    if (this.connecting) return this.state;

    this.wantConnection = true;
    this.clearTimer();
    this.connecting = true;
    this.setState({ ...this.state, status: 'connecting', message: 'Connecting to OBS…' });

    const url = `ws://${this.settings.host}:${this.settings.port}`;
    try {
      await this.obs.disconnect().catch(() => undefined);
      await this.obs.connect(url, this.settings.password || undefined, {
        rpcVersion: 1
      });
      this.attempt = 0;
      this.setState({ ...this.state, status: 'connected', message: `Connected to ${url}` });
      logger.info('obs', `Connected to ${url}`);
      await this.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      this.setState({ ...emptyState(), status: 'error', message: friendlyError(message) });
      logger.error('obs', `Connection failed: ${message}`);
      this.scheduleReconnect();
    } finally {
      this.connecting = false;
    }
    return this.state;
  }

  async disconnect(): Promise<void> {
    this.wantConnection = false;
    this.clearTimer();
    await this.obs.disconnect().catch(() => undefined);
    this.setState({ ...emptyState(), status: 'disconnected', message: 'Not connected' });
    logger.info('obs', 'Disconnected by user.');
  }

  isConnected(): boolean {
    return this.state.status === 'connected';
  }

  /** Reads scenes, inputs, scene items and output state so the UI never asks for typed names. */
  async refresh(): Promise<ObsState> {
    if (!this.isConnected()) return this.state;
    try {
      const sceneList = await this.obs.call('GetSceneList');
      const scenes = (sceneList.scenes as { sceneName: string }[])
        .map((s) => s.sceneName)
        .reverse();
      const inputList = await this.obs.call('GetInputList');
      const inputs = (inputList.inputs as { inputName: string; inputKind: string }[]).map((i) => ({
        name: i.inputName,
        kind: i.inputKind
      }));

      const sceneItems: Record<string, string[]> = {};
      for (const scene of scenes) {
        try {
          const items = await this.obs.call('GetSceneItemList', { sceneName: scene });
          sceneItems[scene] = (items.sceneItems as { sourceName: string }[]).map(
            (i) => i.sourceName
          );
        } catch {
          sceneItems[scene] = [];
        }
      }

      const mutedInputs: string[] = [];
      for (const input of inputs) {
        const res = await this.obs.call('GetInputMute', { inputName: input.name }).catch(() => null);
        if (res?.inputMuted) mutedInputs.push(input.name);
      }

      const stream = await this.obs.call('GetStreamStatus').catch(() => null);
      const record = await this.obs.call('GetRecordStatus').catch(() => null);
      const transitions = await this.obs.call('GetSceneTransitionList').catch(() => null);

      this.setState({
        ...this.state,
        scenes,
        inputs,
        sceneItems,
        currentScene: sceneList.currentProgramSceneName ?? null,
        streaming: Boolean(stream?.outputActive),
        recording: Boolean(record?.outputActive),
        recordPaused: Boolean(record?.outputPaused),
        mutedInputs,
        transitions: transitions
          ? (transitions.transitions as { transitionName: string }[]).map((t) => t.transitionName)
          : []
      });
    } catch (err) {
      logger.error('obs', `Could not read OBS state: ${String(err)}`);
    }
    return this.state;
  }

  /** Executes a single configured OBS action. Throws a readable message on failure. */
  async run(config: ActionConfigMap['obs']): Promise<void> {
    if (!this.isConnected()) {
      throw new Error('OBS is not connected. OBS actions stay unavailable until it connects.');
    }
    const c = config;
    switch (c.command) {
      case 'setScene':
        requireField(c.sceneName, 'a scene');
        await this.obs.call('SetCurrentProgramScene', { sceneName: c.sceneName! });
        break;
      case 'startStream':
        await this.obs.call('StartStream');
        break;
      case 'stopStream':
        await this.obs.call('StopStream');
        break;
      case 'toggleStream':
        await this.obs.call('ToggleStream');
        break;
      case 'startRecord':
        await this.obs.call('StartRecord');
        break;
      case 'stopRecord':
        await this.obs.call('StopRecord');
        break;
      case 'toggleRecord':
        await this.obs.call('ToggleRecord');
        break;
      case 'pauseRecord':
        await this.obs.call('PauseRecord');
        break;
      case 'resumeRecord':
        await this.obs.call('ResumeRecord');
        break;
      case 'setSourceVisible':
      case 'toggleSourceVisible': {
        const sceneName = c.sceneName || this.state.currentScene || '';
        requireField(sceneName, 'a scene');
        requireField(c.sourceName, 'a source');
        const { sceneItemId } = await this.obs.call('GetSceneItemId', {
          sceneName,
          sourceName: c.sourceName!
        });
        let enabled = c.visible ?? true;
        if (c.command === 'toggleSourceVisible') {
          const current = await this.obs.call('GetSceneItemEnabled', { sceneName, sceneItemId });
          enabled = !current.sceneItemEnabled;
        }
        await this.obs.call('SetSceneItemEnabled', {
          sceneName,
          sceneItemId,
          sceneItemEnabled: enabled
        });
        break;
      }
      case 'setInputMute':
        requireField(c.inputName, 'an audio source');
        await this.obs.call('SetInputMute', {
          inputName: c.inputName!,
          inputMuted: c.muted ?? true
        });
        break;
      case 'toggleInputMute':
        requireField(c.inputName, 'an audio source');
        await this.obs.call('ToggleInputMute', { inputName: c.inputName! });
        break;
      case 'setInputVolume':
        requireField(c.inputName, 'an audio source');
        await this.obs.call('SetInputVolume', {
          inputName: c.inputName!,
          inputVolumeDb: clamp(c.volumeDb ?? 0, -100, 26)
        });
        break;
      case 'restartMedia':
      case 'playPauseMedia':
      case 'stopMedia': {
        requireField(c.inputName, 'a media source');
        const map = {
          restartMedia: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_RESTART',
          playPauseMedia: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_PAUSE',
          stopMedia: 'OBS_WEBSOCKET_MEDIA_INPUT_ACTION_STOP'
        } as const;
        await this.obs.call('TriggerMediaInputAction', {
          inputName: c.inputName!,
          mediaAction: map[c.command]
        });
        break;
      }
      case 'setStudioMode':
        await this.obs.call('SetStudioModeEnabled', { studioModeEnabled: c.enabled ?? true });
        break;
      case 'triggerTransition':
        if (c.transitionName) {
          await this.obs.call('SetCurrentSceneTransition', { transitionName: c.transitionName });
        }
        await this.obs.call('TriggerStudioModeTransition');
        break;
      case 'saveReplay':
        try {
          await this.obs.call('SaveReplayBuffer');
        } catch {
          throw new Error('OBS could not save a clip. Turn on the replay buffer first (Settings → Output → Replay Buffer in OBS, then "Start Replay Buffer").');
        }
        break;
      case 'toggleReplayBuffer':
        await this.obs.call('ToggleReplayBuffer');
        break;
      case 'toggleVirtualCam':
        await this.obs.call('ToggleVirtualCam');
        break;
      default:
        throw new Error(`Unknown OBS command: ${String(c.command)}`);
    }
  }

  async destroy() {
    this.wantConnection = false;
    this.clearTimer();
    this.removeAllListeners();
    await this.obs.disconnect().catch(() => undefined);
  }

  private scheduleReconnect() {
    if (!this.wantConnection || !this.settings?.autoReconnect) return;
    this.clearTimer();
    const delay = RECONNECT_STEPS[Math.min(this.attempt, RECONNECT_STEPS.length - 1)];
    this.attempt += 1;
    this.reconnectTimer = setTimeout(() => {
      if (this.wantConnection) void this.connect();
    }, delay);
  }

  private clearTimer() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
  }

  private setState(next: ObsState) {
    this.state = next;
    this.emit('state', next);
  }
}

function requireField(value: string | undefined, what: string): void {
  if (!value || !value.trim()) throw new Error(`This action needs ${what}. Pick one and save.`);
}

function clamp(v: number, min: number, max: number) {
  return Math.min(max, Math.max(min, v));
}

function friendlyError(message: string): string {
  const m = message.toLowerCase();
  if (m.includes('econnrefused') || m.includes('failed to connect')) {
    return 'OBS did not answer. Open OBS and turn on Tools → WebSocket Server Settings.';
  }
  if (m.includes('authentication')) return 'OBS refused the password. Check it in Settings → OBS.';
  if (m.includes('timeout')) return 'OBS did not answer in time. Check the host and port.';
  return message;
}

export const obsManager = new ObsManager();
