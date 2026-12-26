import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import {storageKeys} from '../../api/storage';
import {readNodeRegion, saveNodeRegion} from './nodeRegion';
let stored: Map<string, string>;
beforeEach(() => {
  stored = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value),
    removeItem: (key: string) => void stored.delete(key)
  });
});
afterEach(() => vi.unstubAllGlobals());
it('keeps the region for the next load and forgets it once all are listed again', () => {
  expect(readNodeRegion()).toBe('all');
  saveNodeRegion('HK');
  expect(readNodeRegion()).toBe('HK');
  saveNodeRegion('all');
  expect(readNodeRegion()).toBe('all');
  expect(stored.has(storageKeys.nodeRegion)).toBe(false);
});
it('lists every region when storage is unavailable', () => {
  const raise = () => {
    throw new Error('Storage unavailable');
  };
  vi.stubGlobal('localStorage', {getItem: raise, setItem: raise, removeItem: raise});
  expect(readNodeRegion()).toBe('all');
  expect(() => saveNodeRegion('HK')).not.toThrow();
  expect(() => saveNodeRegion('all')).not.toThrow();
});
