import type { MediaCommand } from './types';

/** Windows virtual-key codes for the media keys. */
export const MEDIA_VK: Record<MediaCommand, number> = {
  playPause: 0xb3,
  next: 0xb0,
  previous: 0xb1,
  stop: 0xb2,
  mute: 0xad,
  volumeDown: 0xae,
  volumeUp: 0xaf
};

/** How many times a media command presses its key (only volume repeats; one step is 2%). */
export function mediaPresses(command: MediaCommand, steps: number): number {
  return command === 'volumeUp' || command === 'volumeDown' ? Math.min(Math.max(Math.round(steps) || 1, 1), 50) : 1;
}

/** PowerShell that presses a media key: extended-key down, then up. */
export function mediaScript(command: MediaCommand, steps = 1): string {
  const vk = MEDIA_VK[command];
  if (vk === undefined) throw new Error(`Unknown media command "${command}".`);
  const times = mediaPresses(command, steps);
  return (
    "Add-Type -Name K -Namespace TD -MemberDefinition '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte vk, byte scan, uint flags, System.UIntPtr extra);'; " +
    `for ($i = 0; $i -lt ${times}; $i++) { [TD.K]::keybd_event(${vk}, 0, 1, [System.UIntPtr]::Zero); [TD.K]::keybd_event(${vk}, 0, 3, [System.UIntPtr]::Zero) }`
  );
}
