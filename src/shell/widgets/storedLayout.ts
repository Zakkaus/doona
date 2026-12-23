import {useSyncExternalStore} from 'react';
// What a save did: wrote the layout, kept the one it was given, could not write it (the session keeps an update until
// the tab closes; a whole layout stays with the editor it came from, as its unsaved draft), or found the stored layout
// changed in another tab since `base` and wrote nothing.
export type Saved = 'saved' | 'unchanged' | 'failed' | 'conflict';
export function storedLayout<Layout extends {version: number}>(key: string, parse: (value: unknown) => Layout, defaults: () => Layout) {
  let cached: Layout | undefined;
  let lastStored: string | null | undefined;
  // The session's layout has not reached storage yet: the last write failed, so the same layout given again writes.
  let unwritten = false;
  // A layout as storage holds it, so two layouts compare alike whatever order their fields were set in.
  const canonical = (layout: unknown) => JSON.stringify(parse(JSON.parse(JSON.stringify(layout))));
  const listeners = new Set<() => void>();
  function read(): Layout {
    if (!cached) {
      try {
        lastStored = localStorage.getItem(key);
        cached = parse(JSON.parse(lastStored ?? 'null'));
      } catch {
        cached = defaults();
      }
    }
    return cached;
  }
  // A function update applies to the stored layout, another tab's changes included. A whole layout made from `base`, as
  // an editor's draft, is refused when the stored layout is no longer `base`, so it never overwrites another tab's.
  function save(update: Layout | ((previous: Layout) => Layout), base?: Layout): Saved {
    let previous = read();
    if (base !== undefined) {
      try {
        if (canonical(JSON.parse(localStorage.getItem(key) ?? 'null')) !== canonical(base)) return 'conflict';
      } catch {
        /* Storage that cannot be read holds no other tab's changes. */
      }
    }
    if (typeof update === 'function') {
      try {
        const stored = localStorage.getItem(key);
        if (lastStored !== undefined && stored !== lastStored) previous = parse(JSON.parse(stored ?? 'null'));
        lastStored = stored;
      } catch {
        /* Keep the session layout when storage is blocked. */
      }
    }
    const layout = typeof update === 'function' ? update(previous) : update;
    // An update that keeps the layout it was given writes nothing and re-renders nobody, once it is stored.
    if (layout === cached && !unwritten) return 'unchanged';
    const changed = layout !== cached;
    const written = persist(layout);
    if (!written && changed && typeof update !== 'function') return 'failed';
    cached = layout;
    unwritten = !written;
    if (changed) listeners.forEach(notify => notify());
    return written ? 'saved' : 'failed';
  }
  function persist(layout: Layout) {
    try {
      const serialized = JSON.stringify(layout);
      localStorage.setItem(key, serialized);
      lastStored = serialized;
      return true;
    } catch {
      return false;
    }
  }
  // Another tab's change counts even while no page shows the layout.
  if (typeof window !== 'undefined')
    window.addEventListener('storage', event => {
      if (event.key !== key && event.key !== null) return;
      cached = undefined;
      listeners.forEach(notify => notify());
    });
  function subscribe(notify: () => void) {
    listeners.add(notify);
    // A page kept while hidden subscribes again when it shows, still drawn from the layout it was left with.
    notify();
    return () => {
      listeners.delete(notify);
    };
  }
  return {read, save, useLayout: () => useSyncExternalStore(subscribe, read)};
}
