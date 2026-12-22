import {useSyncExternalStore} from 'react';
import {pinnedProfile, profileOwner} from '../../api/profiles';
import {storageKeys} from '../../api/storage';

// The page notices the reader closed, kept per backend with the cause each had: it stays closed while the cause holds.
export type Notice = 'dns' | 'flows' | 'rules' | 'config-unrecorded' | 'config-read-only';
type Closed = Record<string, Record<string, string>>;
// What this page load closed, for when storage is unavailable.
const session: Closed = {};
const owner = () => {
  const profile = pinnedProfile();
  return profileOwner(profile?.id ?? '', profile?.api ?? '');
};
function readClosed(): Closed {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(storageKeys.dismissedNotices) ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Closed) : {};
  } catch {
    return {};
  }
}
export function isDismissed(notice: Notice, cause: string): boolean {
  const key = owner();
  return session[key]?.[notice] === cause || readClosed()[key]?.[notice] === cause;
}
export function dismiss(notice: Notice, cause: string) {
  const key = owner();
  session[key] = {...session[key], [notice]: cause};
  const closed = readClosed();
  closed[key] = {...closed[key], [notice]: cause};
  try {
    localStorage.setItem(storageKeys.dismissedNotices, JSON.stringify(closed));
  } catch {
    /* Closed until the page loads again. */
  }
}

const listeners = new Set<() => void>();
function subscribe(notify: () => void) {
  listeners.add(notify);
  // Another tab closed one; a null key is a cleared storage.
  const sync = (event: StorageEvent) => {
    if (event.key === storageKeys.dismissedNotices || event.key === null) notify();
  };
  addEventListener('storage', sync);
  return () => {
    listeners.delete(notify);
    removeEventListener('storage', sync);
  };
}

export function useDismissed(notice: Notice, cause: string): [boolean, () => void] {
  return [
    useSyncExternalStore(subscribe, () => isDismissed(notice, cause)),
    () => {
      dismiss(notice, cause);
      listeners.forEach(notify => notify());
    }
  ];
}
