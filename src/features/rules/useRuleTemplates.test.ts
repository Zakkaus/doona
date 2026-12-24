import {expect, it, vi} from 'vitest';
import {hookHarness} from '../../store/testHelpers';
import type {ConfigSource} from '../../api/model';
import {useRuleTemplates} from './useRuleTemplates';

const apply = vi.hoisted(() => vi.fn());
const module = (id: string, content: string): ConfigSource => ({
  id,
  content,
  path: `config.d/${id}.dae`,
  kind: 'include',
  parent_source_id: 'entry',
  writable: true,
  content_sha256: '',
  bytes: content.length,
  line_count: 1,
  loaded_at: ''
});
const routing = module('routing', 'routing { fallback: direct }');
const sources = [
  {...module('entry', 'include { config.d/*.dae api.dae }'), kind: 'main' as const, writable: false},
  module('group', 'group { my_group { policy: min_moving_avg } }'),
  routing
];
vi.mock('react', async original => ({...(await original<typeof import('react')>()), ...(await import('../../store/testHelpers')).hookHarness.hooks}));
vi.mock('../../store', () => ({
  useCapabilities: () => ({data: {resources: {config: {available: true, writable: true}, nodes: {available: false}}}}),
  useSectionConfig: () => ({data: {sources}}),
  useConfigEditor: () => ({apply}),
  useNodes: () => ({}),
  useGeodata: () => ({}),
  useVersion: () => ({data: {engine: {name: 'dae'}}})
}));
vi.mock('../../store/config', () => ({useCompleteness: () => () => true}));
vi.mock('../../shell/draft', () => ({useDraftGuard: () => ({})}));
vi.mock('../../i18n', async original => {
  const actual = await original<typeof import('../../i18n')>();
  return {...actual, useT: () => actual.translate.bind(null, 'en'), useLang: () => 'en'};
});

it('writes dae routing to its module without introducing group or DNS sections', async () => {
  hookHarness.reset();
  const render = () => hookHarness.render(() => useRuleTemplates({query: '', go: vi.fn()}));
  render().select('single');
  expect(render().canApply).toBe(false);
  expect(render().refusal).toContain('proxy, auto');
  render().select('bypass');
  expect(render().canApply).toBe(true);
  render().open();
  const model = render();
  expect(model.dialog?.dns).toBeNull();
  expect(model.dialog?.after).toContain('domain(geosite:cn) -> direct');
  expect(model.dialog?.after).toContain('fallback: my_group');
  expect(model.dialog?.after).not.toMatch(/group \{|dns \{|policy: score/);
  await model.confirm();
  expect(apply).toHaveBeenCalledWith(routing, model.dialog!.after);
});
