import {expect, it} from 'vitest';
import {historyView, revisionChoices} from './revisions';
import {translate, type Translator} from '../../i18n';
import type {ConfigRevisionList} from '../../api/model';
const t: Translator = (key, params) => translate('en', key, params);
const list: ConfigRevisionList = {
  active: 2,
  max_revisions: 17,
  revisions: [2, 1].map(revision => ({
    revision,
    parent: revision === 2 ? 1 : null,
    created_at: '2026-01-01T00:00:00Z',
    principal: 'operator',
    origin: revision === 2 ? 'write' : 'future-origin',
    bytes: 1024,
    content_sha256: 'digest',
    sources: [{path: '<redacted>', sha256: 'source-digest'}]
  }))
};
it.each([true, false])('projects metadata and head independently of the opaque revision (recorded=%s)', recorded => {
  const store = {recorded};
  const view = historyView(list, store, true, 'en-US', t);
  expect(view.unrecorded).toBe(!recorded);
  expect(view.rows.map(row => [row.id, row.head, row.canRestore, row.originText])).toEqual([
    ['2', true, !recorded, 'Write'],
    ['1', false, true, 'future-origin']
  ]);
  expect(view.rows[0].metadata).toContainEqual(['Changed by', 'operator']);
  expect(view.rows.map(row => row.badge)).toEqual([recorded ? 'Current' : 'Latest backup', null]);
  expect(view.rows[0].sources).toEqual(list.revisions[0].sources);
  expect(historyView(list, store, false, 'en-US', t).rows.every(row => !row.canRestore)).toBe(true);
});
it('keeps absent history empty without claiming an unrecorded store', () => {
  expect(historyView(undefined, undefined, false, 'en-US', t)).toEqual({unrecorded: false, named: false, headNumber: undefined, rows: []});
});
it.each([
  {restored_from: 1234, originText: 'Restored from backup 1,234'},
  {restored_from: null, originText: 'Switch'},
  {restored_from: undefined, originText: 'Switch'}
])('names the backup a switch restored when the backend says (restored_from=$restored_from)', ({restored_from, originText}) => {
  const revision = {...list.revisions[0], origin: 'activate', restored_from};
  expect(historyView({...list, revisions: [revision]}, undefined, true, 'en-US', t).rows[0].originText).toBe(originText);
});
it.each(['en-US', 'de-DE', 'zh-TW'])('formats the confirmation head like the revision title in %s', locale => {
  const revision = {...list.revisions[0], revision: 12345};
  const view = historyView({...list, active: 12345, revisions: [revision]}, undefined, true, locale, t, 12345);
  expect(view.headNumber).toBe(new Intl.NumberFormat(locale).format(12345));
  expect(view.headNumber).toBe(view.rows[0].number);
});
it.each([
  // Every save first, then backups, each content once; revision 8 switched to revision 3.
  {names: {6: 'Old DNS', 3: 'Home'}, choices: ['6', '3', '7', '5', '4'], current: '3'},
  {names: {8: 'Copy', 3: 'Home'}, choices: ['8', '3', '7', '6', '5'], current: '8'},
  {names: {8: 'F', 6: 'E', 5: 'D', 4: 'C', 3: 'B', 2: 'A'}, choices: ['8', '6', '5', '4', '3', '2'], current: '8'},
  {names: {}, choices: ['8', '7', '6', '5', '4'], current: '8'},
  {names: null, choices: ['8', '7', '6', '5', '4'], current: '8'}
])('offers distinct revisions to switch to (names=$names)', ({names, choices, current}) => {
  const revisions = [8, 7, 6, 5, 4, 3, 2, 1].map(revision => ({
    ...list.revisions[0],
    revision,
    parent: revision - 1 || null,
    ...(revision === 8 ? {origin: 'activate', restored_from: 3} : {}),
    ...(names ? {name: (names as Record<number, string>)[revision] ?? null} : {}),
    content_sha256: String(revision === 8 ? 3 : revision)
  }));
  const switching = {...list, active: 8, revisions};
  const view = historyView(switching, {recorded: true}, true, 'en-US', t);
  expect(view.named).toBe(!!names);
  const menu = revisionChoices(view);
  expect(menu.choices.map(row => row.id)).toEqual(choices);
  expect(menu.current).toBe(current);
  expect(revisionChoices(historyView(switching, {recorded: false}, true, 'en-US', t)).current).toBe('');
});
