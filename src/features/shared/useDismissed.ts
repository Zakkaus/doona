import {useSyncExternalStore} from 'react';
import {pinnedOwner} from '../../api/profiles';
import {readRecord, storageKeys} from '../../api/storage';

// The page notices the reader closed, kept per backend with the cause each had: it stays closed while the cause holds.
export type Notice = 'dns' | 'flows' | 'rules' | 'config-unrecorded' | 'config-read-only';
type Closed = Record<string, Record<string, string>>;
// What this page load closed, for when storage is unavailable.
const session: Closed = {};
const readClosed = () => readRecord<Closed[string]>(storageKeys.dismissedNotices);
export function isDismissed(notice: Notice, cause: string): boolean {
  const key = pinnedOwner();
  return session[key]?.[notice] === cause || readClosed()[key]?.[notice] === cause;
}
export function dismiss(notice: Notice, cause: string) {
  const key = pinnedOwner();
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
