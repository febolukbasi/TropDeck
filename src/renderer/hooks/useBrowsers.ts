import { useEffect, useState } from 'react';

export interface Browser {
  name: string;
  path: string;
}

let cached: Browser[] | null = null;

/** Browsers installed on this PC (Windows only; empty elsewhere). */
export function useBrowsers(): Browser[] {
  const [list, setList] = useState<Browser[]>(cached ?? []);
  useEffect(() => {
    let alive = true;
    void window.tropdeck.system.browsers().then((b) => {
      cached = b;
      if (alive) setList(b);
    });
    return () => {
      alive = false;
    };
  }, []);
  return list;
}

/** A saved browser path that is no longer installed still shows up, so the choice isn't silently lost. */
export function withSaved(list: Browser[], saved: string): Browser[] {
  if (!saved || saved === '::default' || list.some((b) => b.path.toLowerCase() === saved.toLowerCase())) return list;
  return [...list, { name: `${saved.split(/[\\/]/).pop()} (not found)`, path: saved }];
}
