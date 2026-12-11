import { useEffect, useState } from 'react';

/**
 * The home hero backdrop is the Largest Contentful Paint element. Every other
 * image on the first screen competes with it for the same slow mobile link:
 * the next slide, the decorative title artwork, the "up next" thumbnails and
 * the catalog cards. Waiting until the active backdrop has actually decoded
 * before requesting the rest keeps the LCP request first in line.
 *
 * The state lives outside React so every card can subscribe without a context
 * provider, and it starts as `false` on both the server and the first client
 * render, which keeps hydration byte-for-byte identical.
 */
let ready = false;
const listeners = new Set<() => void>();

export function markHeroMediaReady() {
  if (ready) return;
  ready = true;
  for (const listener of listeners) listener();
}

export function useHeroMediaReady() {
  const [value, setValue] = useState(ready);
  useEffect(() => {
    if (ready) {
      setValue(true);
      return;
    }
    const listener = () => setValue(true);
    listeners.add(listener);
    return () => { listeners.delete(listener); };
  }, []);
  return value;
}

/** Marks the hero ready for an image that may have finished before hydration. */
export function markHeroImageNode(node: HTMLImageElement | null) {
  if (node && node.complete && node.naturalWidth > 0) markHeroMediaReady();
}
