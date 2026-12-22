import {pinnedOwner} from '../api/profiles';
import {readRecord, storageKeys} from '../api/storage';
// The reasons (api/selectors subscriptionReasons) that were present when the Nodes page was last open, per backend.
// The copy in memory serves this page load where storage is unavailable.
let held: Record<string, string[]> = {};
const readStored = () => readRecord<string[]>(storageKeys.subscriptionSeen);
export function readSeen(): string[] {
  const key = pinnedOwner();
  const stored = held[key] ?? readStored()[key];
  return (held[key] = Array.isArray(stored) ? stored : []);
}
// Another tab's Nodes page counts too: its save arrives through the storage event.
export function subscribeSeen(notify: () => void) {
  const sync = (event: StorageEvent) => {
    if (event.key !== storageKeys.subscriptionSeen && event.key !== null) return;
    held = {};
    notify();
  };
  addEventListener('storage', sync);
  return () => removeEventListener('storage', sync);
}
export function saveSeen(reasons: string[]) {
  const key = pinnedOwner();
  held[key] = reasons;
  try {
    localStorage.setItem(storageKeys.subscriptionSeen, JSON.stringify({...readStored(), [key]: reasons}));
  } catch {
    /* Retain this page load's copy. */
  }
}
