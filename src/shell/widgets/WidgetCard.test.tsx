import {renderToStaticMarkup} from 'react-dom/server';
import {expect, it, vi} from 'vitest';
import type * as Store from '../../store';
import type {ReadState} from '../../ui/ModuleState';
import {WidgetCard} from './WidgetCard';

const read = vi.hoisted(() => ({state: {} as unknown}));
vi.mock('./modules', () => ({modules: {history: {use: () => ({state: read.state, data: null}), views: {area: () => 'chart'}}}}));
vi.mock('../../store', async original => ({
  ...(await original<typeof Store>()),
  useCapabilities: () => ({data: {resources: {traffic_history: {available: false}}}})
}));
vi.mock('../missingLazy', () => ({LazyMissingData: ({id}: {id: string}) => `why ${id}`}));

const ready: ReadState = {loading: false, error: null, retry: () => {}, stale: false, missing: null};
const error = new Error('offline');
it.each([
  ['drawn', {}, true],
  ['drawn from an earlier read', {error, stale: true}, true],
  ['loading', {loading: true}, false],
  ['failed', {error}, false],
  ['refused', {missing: 'forbidden'}, false]
] as const)('says why a chart has no history only once it is drawn: %s', (_, state, expected) => {
  read.state = {...ready, ...state};
  const html = renderToStaticMarkup(<WidgetCard item={{id: 'history', size: 'large', form: 'area', range: 'h1'}} />);
  expect(html.includes('why traffic_history')).toBe(expected);
  expect(html.includes('chart')).toBe(expected);
});
