import {afterEach, beforeEach, expect, it, vi} from 'vitest';
import type {Profile} from '../../api/profiles';
import {dismiss, isDismissed} from './useDismissed';
const profile = vi.hoisted(() => ({current: undefined as Profile | undefined}));
vi.mock('../../api/profiles', async importOriginal => {
  const actual = await importOriginal<typeof import('../../api/profiles')>();
  return {...actual, pinnedOwner: () => actual.profileOwner(profile.current?.id ?? '', profile.current?.api ?? '')};
});
const home: Profile = {id: 'home', name: 'Home', api: 'http://router:2023', token: ''};
beforeEach(() => {
  const stored = new Map<string, string>();
  profile.current = home;
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => stored.get(key) ?? null,
    setItem: (key: string, value: string) => void stored.set(key, value)
  });
});
afterEach(() => vi.unstubAllGlobals());

it('keeps a notice closed for its cause and its backend only', async () => {
  dismiss('dns', 'recorder-off');
  // A new page load reads it back from storage.
  vi.resetModules();
  const loaded = await import('./useDismissed');
  expect(loaded.isDismissed('dns', 'recorder-off')).toBe(true);
  expect(loaded.isDismissed('dns', 'mode-off')).toBe(false);
  expect(loaded.isDismissed('flows', 'recorder-off')).toBe(false);
  profile.current = undefined;
  expect(loaded.isDismissed('dns', 'recorder-off')).toBe(false);
});

it('keeps a notice closed for this page load when storage is unavailable', () => {
  const raise = () => {
    throw new Error('Storage unavailable');
  };
  vi.stubGlobal('localStorage', {getItem: raise, setItem: raise});
  dismiss('rules', 'mode-off');
  expect(isDismissed('rules', 'mode-off')).toBe(true);
});
