import {expect, it, vi} from 'vitest';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {translate} from '../../i18n';
import {cardGroup} from './modules/controls';
import {chartedRates, StatusNote} from './modules/runtime';
import {shareRows} from './modules/shares';
import {daysBefore, merged} from './modules/usage';
import {modules} from './modules';
import {registry, type WidgetId} from './layout';
const groups = [
  {id: 'auto', policy: {kind: 'urltest'}},
  {id: 'proxy', policy: {kind: 'selector'}},
  {id: 'media', policy: {kind: 'selector'}}
];
it.each([
  ['the chosen group', 'media', 'media'],
  ['the first manual group without a choice', undefined, 'proxy'],
  ['the first manual group when the choice is gone', 'removed', 'proxy']
])('picks %s', (_name, chosen, expected) => expect(cardGroup(groups, chosen)?.id).toBe(expected));
it('finds nothing without a manual group, so the card offers to create one', () => expect(cardGroup(groups.slice(0, 1), undefined)).toBeUndefined());
it.each([
  [
    'splits the total among the rows with a value',
    [
      {name: 'a', count: 3},
      {name: 'b', count: 1},
      {name: 'c', count: 0}
    ],
    [75, 25],
    ['#0', '#1']
  ],
  [
    'keeps a share measured against a larger total',
    [
      {name: 'a', count: 3, percent: 30},
      {name: 'b', count: 1, color: 'red'}
    ],
    [30, 25],
    ['#0', 'red']
  ]
])('%s', (_name, rows, pct, colors) => {
  const shares = shareRows(rows, ['#0', '#1']);
  expect(shares.rows.map(row => row.pct)).toEqual(pct);
  expect(shares.rows.map(row => row.color)).toEqual(colors);
});
it('leaves out a share of nothing, unless it has a note to show', () => {
  expect(shareRows([{name: 'a', count: 0}], []).rows).toEqual([]);
  expect(shareRows([{name: 'a', count: 0, note: '2 failures'}], ['#0']).rows).toMatchObject([{name: 'a', note: '2 failures'}]);
});
it.each([
  ['a charted rate widget leaves its rates to the legend', 'speed', 'medium', 'sparkline', true],
  ['a large area chart', 'history', 'large', 'area', true],
  ['one direction charted', 'download', 'medium', 'area', true],
  ['the key-value form lists the rates itself', 'speed', 'medium', 'kv', false],
  ['a small widget has no chart', 'speed', 'small', 'sparkline', false],
  ['cumulative traffic is not a rate', 'traffic', 'medium', 'kv', false]
] as const)('%s', (_name, id, size, form, expected) => expect(chartedRates({id, size}, form)).toBe(expected));

const statusLine = (limited: string | null) =>
  renderToStaticMarkup(
    createElement(StatusNote, {
      status: {tone: 'ok', text: 'Running', uptime: '1 h', version: 'honk 1.0', limited, notices: null},
      t: (key, params) => translate('en', key, params)
    })
  );
it.each([0, 1, 7])('status offers one overview link with %i features off', count => {
  const limited = count ? translate('en', 'act.limited', {n: count}) : null;
  const links = [...statusLine(limited).matchAll(/<a\b[^>]*>(.*?)<\/a>/gs)];
  expect(links).toHaveLength(1);
  // Counting the features that are off links to the card that lists them.
  expect(links[0][0]).toContain(count ? 'href="#/overview?card=limits"' : 'href="#/overview"');
  expect(links[0][1].replace(/<[^>]*>/g, '')).toBe(limited ?? translate('en', 'act.viewDetails'));
});
it('draws each form its registry entry lists, and no other', () => {
  for (const id of Object.keys(registry) as WidgetId[]) expect(Object.keys(modules[id].views).sort(), id).toEqual([...registry[id].forms].sort());
});
it('counts back local days, and adds up a repeated hour, when the clock is set back', () => {
  vi.stubEnv('TZ', 'Europe/Berlin');
  try {
    const now = Date.parse('2026-10-25T22:30:00Z');
    expect(Array.from({length: 7}, (_, i) => new Date(daysBefore(now, i)).getDate())).toEqual([25, 24, 23, 22, 21, 20, 19]);
  } finally {
    vi.unstubAllEnvs();
  }
  const hour = {date: '2026-10-25', hour: 2, at: 0, down: 3, up: 1, connections: 2};
  expect(merged([hour, {...hour, down: 4, connections: null}])).toEqual({down: 7, up: 2, connections: 2});
  expect(merged([])).toBeUndefined();
});
