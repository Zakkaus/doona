import {expect, it} from 'vitest';
import {translate, type Translator} from '../i18n';
import {ApiError} from '../api/error';
import {freshnessText, missingFrom, readState} from './ModuleState';

const t: Translator = (key, params) => translate('en', key, params);
const read = (data: unknown, error: Error | null = null, fresh?: () => {at: number | undefined; every: number} | null) => ({
  data,
  loading: false,
  error,
  refetch: () => {},
  fresh
});

it('names why a read has nothing to draw', () => {
  expect(readState(read(undefined), {missing: 'unsupported'})).toMatchObject({missing: 'unsupported', loading: false});
  // A first read refused with a 403 is a dash, not an error to retry; a refresh refused over data keeps the figures.
  expect(readState(read(undefined, new ApiError(403, 'forbidden', 'no'))).missing).toBe('forbidden');
  expect(readState(read([], new ApiError(403, 'forbidden', 'no')))).toMatchObject({missing: null, stale: true});
  expect(readState(read(undefined, new ApiError(500, 'internal', 'broken'))).missing).toBeNull();
  expect(missingFrom(new ApiError(403, 'forbidden', 'no'))).toBe('forbidden');
  expect(missingFrom(new Error('offline'))).toBe('failed');
  expect(missingFrom(null)).toBeNull();
});

it('takes the data time from the first read that keeps one', () => {
  const first = () => ({at: 1000, every: 5000});
  const state = readState([read([]), read([], null, first), read([], null, () => ({at: 0, every: 60000}))]);
  expect(state.fresh).toBe(first);
});

it('says when the data was read and how often', () => {
  const now = Date.parse('2026-12-15T00:00:12Z');
  const at = Date.parse('2026-12-15T00:00:00Z');
  expect(freshnessText({at, every: 10000}, t, 'en-US', now)).toBe('Updated 12 seconds ago, every 10 sec');
  expect(freshnessText({at, every: 0}, t, 'en-US', now)).toBe('Updated 12 seconds ago, then on each change');
  expect(freshnessText({at: undefined, every: 10000}, t, 'en-US', now)).toBe(t('widgets.missing.notQueried'));
  expect(freshnessText('live', t, 'en-US', now)).toBe('Updated live');
});
