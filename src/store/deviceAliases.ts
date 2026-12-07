import {useSyncExternalStore} from 'react';
import {storageKeys} from '../api/storage';

// Names the reader gave devices, by MAC address, kept in this browser only; the backend never sees them.
export type DeviceAliases = Readonly<Record<string, string>>;
// The stored names, or undefined when storage is blocked.
function stored(): DeviceAliases | undefined {
  let text: string | null;
  try {
    text = localStorage.getItem(storageKeys.deviceAliases);
  } catch {
    return undefined;
  }
  try {
    const value: unknown = JSON.parse(text ?? '{}');
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as DeviceAliases) : {};
  } catch {
    return {};
  }
}
let current: DeviceAliases | undefined;
const listeners = new Set<() => void>();
const snapshot = () => (current ??= stored() ?? {});
// Another tab's names arrive through the storage event, as the dashboard layout's do.
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  const sync = (event: StorageEvent) => {
    if (event.key !== storageKeys.deviceAliases && event.key !== null) return;
    current = undefined;
    listener();
  };
  addEventListener('storage', sync);
  return () => {
    listeners.delete(listener);
    removeEventListener('storage', sync);
  };
};
// An empty name removes the alias, so the device shows its address again. The stored names are read again first, so a
// name another tab saved meanwhile stays; blocked storage keeps this session's.
export function saveDeviceAlias(mac: string, name: string) {
  const next = {...(stored() ?? snapshot())};
  if (name.trim()) next[mac] = name.trim();
  else delete next[mac];
  current = next;
  try {
    localStorage.setItem(storageKeys.deviceAliases, JSON.stringify(next));
  } catch {
    /* Retain this session's names. */
  }
  listeners.forEach(listener => listener());
}
export const useDeviceAliases = () => useSyncExternalStore(subscribe, snapshot);
