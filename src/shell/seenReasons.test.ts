import {expect, it, vi} from 'vitest';
import {readSeen, saveSeen} from './seenReasons';

it('keeps what was seen for this page load where storage is unavailable', () => {
  const refuse = () => {
    throw new Error('denied');
  };
  vi.stubGlobal('localStorage', {getItem: refuse, setItem: refuse});
  expect(readSeen()).toEqual([]);
  saveSeen(['a expiring 2026-03-02']);
  expect(readSeen()).toEqual(['a expiring 2026-03-02']);
  vi.unstubAllGlobals();
});
