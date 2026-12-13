import {useSyncExternalStore} from 'react';
// What a save did: wrote the layout, kept the one it was given, could not write it (the session keeps it until the
// tab closes), or found the stored layout changed in another tab since `base` and wrote nothing.
export type Saved = 'saved' | 'unchanged' | 'failed' | 'conflict';
export function storedLayout<Layout extends {version: number}>(
  key: string,
  parse: (value: unknown) => Layout,
  defaults: () => Layout,
  migrate?: (layout: Layout, absent: boolean, persist: (layout: Layout) => boolean) => Layout
) {
  let cached: Layout | undefined;
  let lastStored: string | null | undefined;
  const listeners = new Set<() => void>();
  function read(): Layout {
    if (!cached) {
      try {
        lastStored = localStorage.getItem(key);
        cached = parse(JSON.parse(lastStored ?? 'null'));
        if (migrate) cached = migrate(cached, lastStored === null, persist);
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
        if (JSON.stringify(parse(JSON.parse(localStorage.getItem(key) ?? 'null'))) !== JSON.stringify(base)) return 'conflict';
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
    // An update that keeps the layout it was given writes nothing and re-renders nobody.
    if (layout === cached) return 'unchanged';
    cached = layout;
    const written = persist(layout);
    listeners.forEach(notify => notify());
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
  function subscribe(notify: () => void) {
    listeners.add(notify);
    const sync = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return;
      cached = undefined;
      notify();
    };
    addEventListener('storage', sync);
    return () => {
      listeners.delete(notify);
      removeEventListener('storage', sync);
    };
  }
  return {read, save, useLayout: () => useSyncExternalStore(subscribe, read)};
}
