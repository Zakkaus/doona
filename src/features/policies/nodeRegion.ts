import {storageKeys} from '../../api/storage';
// The region the node grids list, or 'all'. One choice for every group in this browser, as with aliveOnly.ts.
export function readNodeRegion(): string {
  try {
    return localStorage.getItem(storageKeys.nodeRegion) ?? 'all';
  } catch {
    return 'all';
  }
}
export function saveNodeRegion(region: string) {
  try {
    if (region === 'all') localStorage.removeItem(storageKeys.nodeRegion);
    else localStorage.setItem(storageKeys.nodeRegion, region);
  } catch {
    /* Retain this session's choice. */
  }
}
