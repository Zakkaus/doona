import {afterEach, expect, it, vi} from 'vitest';
import {dashboardDefaults, mapWidgets} from './dashboardLayout';
afterEach(() => vi.unstubAllGlobals());
// A storage of one key, whose writes fail when `fail` says so.
async function store(stored: unknown, fail = () => false) {
  vi.resetModules();
  const values = new Map(stored === undefined ? [] : [['doona-dashboard', JSON.stringify(stored)]]);
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {
      if (fail()) throw new Error('quota');
      values.set(key, value);
    },
    removeItem: (key: string) => values.delete(key)
  });
  return {values, ...(await import('./dashboardSettings'))};
}
it('reads a saved layout, and a layout that no longer parses as the default preset', async () => {
  const saved = dashboardDefaults('node');
  expect((await store(saved)).readDashboard()).toEqual(saved);
  expect((await store({version: 3, sections: []})).readDashboard()).toEqual(dashboardDefaults());
});
it('reports a write that fails, and keeps the layout for the session', async () => {
  const {saveDashboard, readDashboard} = await store(undefined, () => true);
  const draft = dashboardDefaults('traffic');
  expect(saveDashboard(() => draft)).toBe('failed');
  expect(readDashboard()).toBe(draft);
  // The same draft given again tries the write again rather than passing for saved.
  expect(saveDashboard(draft)).toBe('failed');
});
it("leaves an editor's draft that could not be written unsaved", async () => {
  const {saveDashboard, readDashboard} = await store(undefined, () => true);
  const base = readDashboard();
  const draft = dashboardDefaults('traffic');
  expect(saveDashboard(draft, base)).toBe('failed');
  expect(readDashboard()).toBe(base);
  expect(saveDashboard(draft, base)).toBe('failed');
});
it("refuses a draft over another tab's changes until it is written without its base", async () => {
  const {values, saveDashboard, readDashboard} = await store(dashboardDefaults());
  const base = readDashboard();
  const draft = dashboardDefaults('node');
  // Another tab saves a layout of its own while this one edits.
  values.set('doona-dashboard', JSON.stringify(dashboardDefaults('traffic')));
  expect(saveDashboard(draft, base)).toBe('conflict');
  expect(JSON.parse(values.get('doona-dashboard')!).preset).toBe('traffic');
  expect(saveDashboard(draft)).toBe('saved');
  expect(JSON.parse(values.get('doona-dashboard')!).preset).toBe('node');
});
it("applies a card's own choice to the stored layout, another tab's changes included", async () => {
  const {values, saveDashboard, readDashboard} = await store(dashboardDefaults());
  readDashboard();
  values.set('doona-dashboard', JSON.stringify(dashboardDefaults('traffic')));
  expect(saveDashboard(previous => mapWidgets(previous, item => (item.id === 'history' ? {...item, range: 'h1'} : item)))).toBe('saved');
  expect(readDashboard()).toMatchObject({preset: 'traffic'});
  expect(readDashboard().items.find(item => item.id === 'history')?.range).toBe('h1');
});
it('takes a layout changed in this tab, its fields in another order, as the stored one', async () => {
  const {saveDashboard, readDashboard} = await store(dashboardDefaults());
  const changed = mapWidgets(readDashboard(), item => (item.id === 'history' ? {...item, range: 'h1'} : item));
  expect(saveDashboard(changed)).toBe('saved');
  expect(saveDashboard(dashboardDefaults('node'), changed)).toBe('saved');
});
