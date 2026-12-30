/** Start-menu apps (including Microsoft Store apps) are started as shell:AppsFolder\\<AppID>. */
export const APPS_FOLDER = 'shell:AppsFolder\\';

/** The AppID part of a Start-menu app target, or null when the target is a normal file or program. */
export function appIdOf(target: string): string | null {
  const t = (target ?? '').trim();
  if (!t.toLowerCase().startsWith(APPS_FOLDER.toLowerCase())) return null;
  const id = t.slice(APPS_FOLDER.length);
  // AppIDs look like "Claude_pzs8sxrjxfjjc!Claude", "Microsoft.WindowsCalculator_8wekyb3d8bbwe!App",
  // "{GUID}\\Folder\\app.exe" or a full path. It is passed to explorer.exe as one argument (no shell),
  // so only quotes, angle brackets, pipes and control characters are refused.
  // eslint-disable-next-line no-control-regex
  return /^[^"<>|\u0000-\u001f]{1,300}$/.test(id) ? id : null;
}

/** A guess at the process name of an app from its display name ("Claude" -> "Claude"), for bringing it to the front. */
export function processGuess(displayName: string): string | null {
  const word = (displayName ?? '').trim().split(/\s+/)[0]?.replace(/[^\w.-]/g, '');
  return word ? word : null;
}
