import {expect, it, vi} from 'vitest';
import {engineOf} from '../../api/engines';
import type {ConfigSource} from '../../api/model';
import {translate, type Translator} from '../../i18n';
import {writeDeviceScope} from '../../dae/deviceScopeEdit';
import {writeTemplate} from '../../dae/setup';
import {refusalLink, refusalReason, routingSources, ruleViewMode, templateImpact, templatesView, templateTarget, templateWrites} from './template';

const t: Translator = (key, params, pluralParam, precision) => translate('en', key, params, pluralParam, precision);
const source = (id: string, content: string, kind: ConfigSource['kind'] = 'include'): ConfigSource => ({
  id,
  path: `/etc/honk/${id}.dae`,
  kind,
  parent_source_id: kind === 'main' ? null : 'main',
  writable: true,
  loaded_at: '2026-09-30T00:00:00Z',
  content,
  content_sha256: '',
  bytes: content.length,
  line_count: 1
});

it('names the template the one routing file holds, in plain words', () => {
  const main = source('main', writeTemplate('group { proxy {} }\n', 'bypass', [], {t}), 'main');
  const view = templatesView([main, source('extra', 'node { a: "vless://x" }\n')], t);
  expect(view.current?.name).toBe('Bypass mainland China');
  expect(view.current?.help).toContain('Connects directly for mainland-China games');
  expect(view.primary.map(choice => choice.id)).toEqual(['bypass', 'gfw', 'global']);
});

it.each([
  {blockAds: false, blockQuic: true, networkManagerDirect: true},
  {blockAds: true, blockQuic: false, networkManagerDirect: false},
  {blockAds: false, blockQuic: false, networkManagerDirect: true},
  {blockAds: true, blockQuic: true, networkManagerDirect: false}
])('restores and writes template options $blockAds/$blockQuic/$networkManagerDirect', options => {
  const main = source('main', writeTemplate('', 'bypass', [], {t, ...options}), 'main');
  expect(templatesView([main], t)).toMatchObject(options);
  for (const sources of [[], [source('main', 'routing { fallback: direct }', 'main')]])
    expect(templatesView(sources, t)).toMatchObject({blockAds: false, blockQuic: true, networkManagerDirect: true});
  const {plain, withDns} = templateWrites('bypass', source('main', '', 'main'), [], t, options);
  for (const write of [plain, withDns]) expect(templatesView([source('main', write!.after, 'main')], t)).toMatchObject(options);
});

it('keeps a device scope when a template is applied, and still recognises the template', () => {
  const scoped = (text: string) => writeDeviceScope(text, {mode: 'except', devices: ['00:00:5e:00:53:07', '10.0.0.9']})!;
  const main = source('main', scoped(writeTemplate('', 'bypass', [], {t})), 'main');
  expect(templatesView([main], t)).toMatchObject({current: {id: 'bypass'}, blockAds: false, blockQuic: true, networkManagerDirect: true});
  const {after} = templateWrites('gfw', main, [main], t, {blockAds: true}).plain;
  const lines = ["  mac('00:00:5e:00:53:07') -> direct(must)", '  sip(10.0.0.9) -> direct(must)'];
  expect(after).toContain(`routing {\n${lines.join('\n')}\n`);
  expect(templateImpact('gfw', main, [main], [], t).keptScope).toEqual(lines.map(line => line.trim()));
  expect(templatesView([source('main', after, 'main')], t)).toMatchObject({current: {id: 'gfw'}, blockAds: true});
  expect(templatesView([source('main', scoped('routing {\n  fallback: direct\n}\n'), 'main')], t)).toMatchObject({blockQuic: true, networkManagerDirect: true});
});

it('keeps the optional rules that custom routing holds', () => {
  const custom = (rules: string[]) => [source('main', `routing {\n${rules.map(rule => `  ${rule}\n`).join('')}  fallback: proxy\n}`, 'main')];
  expect(templatesView(custom(['domain(geosite:openai) -> proxy', 'domain(geosite:category-ads-all) -> block']), t)).toMatchObject({
    blockAds: true,
    blockQuic: false,
    networkManagerDirect: false
  });
  expect(templatesView(custom(['pname(NetworkManager) -> direct', "domain('geosite:cn') -> direct"]), t)).toMatchObject({
    blockAds: false,
    blockQuic: false,
    networkManagerDirect: true
  });
  expect(templatesView(custom(['l4proto(udp) && dport(443) -> block']), t)).toMatchObject({blockAds: false, blockQuic: true, networkManagerDirect: false});
  expect(templatesView(custom(['domain(geosite:openai) -> proxy']), t)).toMatchObject({blockAds: false, blockQuic: false, networkManagerDirect: false});
  const split = [...custom(['domain(geosite:category-ads-all) -> block']), source('extra', 'routing {\n  l4proto(udp) && dport(443) -> block\n}')];
  expect(templatesView(split, t)).toMatchObject({blockAds: true, blockQuic: true, networkManagerDirect: false});
});

it('shows region flags in the apply impact while other labels stay plain', () => {
  const main = source('main', '', 'main');
  const created = templateImpact('regions', main, [main], [], t).created;
  expect(created.find(group => group.name === 'hk')?.label).toBe('🇭🇰 Hong Kong');
  expect(created.find(group => group.name === 'proxy')?.label).toBe('Proxy');
  expect(templateImpact('homebound', main, [main], [], t).created).toEqual([{name: 'cn', label: '🇨🇳 Mainland China'}]);
});

it('says which groups each template creates', () => {
  const view = templatesView([], t);
  expect(view.more.map(choice => choice.id)).toEqual(['single', 'services', 'regions', 'homebound']);
  expect(view.more[0].help).toContain('Uses the groups proxy, auto, creating any that are missing.');
  expect(view.more[1].help).toContain('proxy, auto, telegram, media, apple');
});

it('reads routing split over files, or held by a generated file, as custom', () => {
  const bypass = writeTemplate('group { proxy {} }\n', 'bypass', [], {t});
  expect(templatesView([source('main', bypass, 'main'), source('more', 'routing { fallback: proxy }\n')], t).current).toBeNull();
  expect(routingSources([source('gen', bypass, 'generated')])).toEqual([]);
  expect(templatesView([source('main', bypass.replace('fallback: proxy', 'fallback: direct'), 'main')], t).current).toBeNull();
});

const input = (sources: ConfigSource[], patch: Partial<Parameters<typeof templateTarget>[0]> = {}) =>
  templateTarget({sources, configWritable: true, daeText: true, complete: () => true, holdsCredentials: () => false, oneSection: true, denied: null, ...patch});

it('writes the one file that holds the routing, or the main file when none does', () => {
  const main = source('main', 'group { proxy {} }\n', 'main');
  const rules = source('rules', 'routing { fallback: proxy }\n');
  expect(input([main, rules])).toEqual({source: rules, refusal: null});
  expect(input([main])).toEqual({source: main, refusal: null});
});

it('refuses routing split over files and files it may not write', () => {
  const main = source('main', 'routing {\n  include rules.dae\n  fallback: proxy\n}\n', 'main');
  expect(input([main, source('more', 'routing { fallback: direct }\n')]).refusal).toBe('split');
  const plain = source('main', 'routing { fallback: proxy }\n', 'main');
  expect(input([plain], {configWritable: false}).refusal).toBe('writesOff');
  expect(input([plain], {daeText: false}).refusal).toBe('syntax');
  expect(input([plain], {holdsCredentials: () => true}).refusal).toBe('secret');
  expect(input([{...plain, writable: false}]).refusal).toBe('readOnly');
  expect(input([plain], {complete: () => false}).refusal).toBe('incomplete');
  const bySection = {...plain, sectionsOnly: true as const};
  expect(input([bySection], {holdsCredentials: () => true}).refusal).toBeNull();
  expect(input([bySection], {holdsCredentials: () => true, oneSection: false}).refusal).toBe('secret');
  expect(input([bySection], {oneSection: false}).refusal).toBe('readOnly');
  expect(input([plain], {denied: 'main'}).refusal).toBe('denied');
  expect(input([]).refusal).toBe('noSource');
  expect(refusalReason('secret', plain, t)).toBe(
    'main.dae holds a native_api or clash_api secret or nested section, which the backend does not write back. Edit the file on the host.'
  );
});

it('links each refusal to the docs on lifting it, and none where the refusal already says how', () => {
  const docs = 'https://daeuniverse.org/doona/';
  const cases = [
    ['writesOff', `${docs}troubleshooting#read-only`],
    ['readOnly', `${docs}troubleshooting#read-only`],
    ['denied', `${docs}troubleshooting#read-only`],
    ['incomplete', `${docs}troubleshooting#read-only`],
    ['noSource', `${docs}feature-requirements#req-rules`],
    ['syntax', `${docs}feature-requirements#req-rules`],
    ['split', undefined],
    ['secret', undefined]
  ] as const;
  for (const [refusal, href] of cases) expect(refusalLink(refusal, t, 'en')?.href).toBe(href);
});

it("refuses a file as the engine does: only for an experimental listener's secret or nested section", () => {
  const refusal = (listener: string) =>
    input([source('main', `routing { fallback: proxy }\nexperimental {\n  ${listener}\n}\n`, 'main')], {holdsCredentials: engineOf(version).holdsCredentials})
      .refusal;
  expect(refusal("native_api { listen: '127.0.0.1:9090' }")).toBeNull();
  expect(refusal("native_api { secret: '<redacted>' }")).toBe('secret');
  expect(refusal("clash_api { tls { cert: '/etc/honk/api.pem' } }")).toBe('secret');
});

it('allows routing includes and lists the paths removed by applying a template', () => {
  const main = source(
    'main',
    "include { groups.dae }\nrouting {\n  include rules.dae # kept on disk\n  include 'rules/more rules.dae'\n  include rules/*.dae\n  fallback: proxy\n}\n",
    'main'
  );
  expect(input([main])).toEqual({source: main, refusal: null});
  expect(templateImpact('global', main, [main], [], t).removedIncludes).toEqual(['rules.dae', "'rules/more rules.dae'", 'rules/*.dae']);
  const {plain} = templateWrites('global', main, [main], t);
  expect(plain.after).not.toContain('include rules.dae');
  expect(plain.after).toContain('include { groups.dae }');
  expect(plain.diff).toContainEqual({kind: 'del', text: '  include rules.dae # kept on disk'});
});

it('counts parentheses inside routing independently of earlier unquoted paths', () => {
  const main = source(
    'main',
    'global { log_file: /var/log/honk(.log }\nrouting {\n  domain(\n    include\n  ) -> direct\n  include rules.dae\n  fallback: include\n}\n',
    'main'
  );
  expect(templateImpact('global', main, [main], [], t).removedIncludes).toEqual(['rules.dae']);
});

it('lists the groups a template creates and the existing ones it routes to, flagging one pinned to a node', () => {
  const main = source('main', 'group {\n  proxy { filter: name(hk-01) }\n}\nrouting { fallback: proxy }\n', 'main');
  expect(templateImpact('bypass', main, [main], [], t)).toEqual({
    created: [],
    reused: [{name: 'proxy', pinned: true}],
    collisions: [],
    removedIncludes: [],
    keptScope: []
  });
  expect(templateImpact('single', main, [main], ['auto'], t)).toEqual({
    created: [{name: 'auto', label: 'Automatic'}],
    reused: [{name: 'proxy', pinned: true}],
    collisions: ['auto'],
    removedIncludes: [],
    keptScope: []
  });
  const open = source('main', 'group {\n  proxy { filter: subtag(sub) policy: min_moving_avg }\n}\n', 'main');
  expect(templateImpact('gfw', open, [open], [], t).reused).toEqual([{name: 'proxy', pinned: false}]);
});

it('creates the default group only when no file declares one, and reuses one declared elsewhere', () => {
  const empty = source('main', 'routing { fallback: direct }\n', 'main');
  expect(templateImpact('global', empty, [empty], [], t)).toEqual({
    created: [{name: 'proxy', label: null}],
    reused: [],
    collisions: [],
    removedIncludes: [],
    keptScope: []
  });
  const other = source('groups', 'group { proxy { policy: fixed(0) } }\n');
  expect(templateImpact('services', empty, [empty, other], [], t).reused).toEqual([{name: 'proxy', pinned: true}]);
});

it('takes a group named include as a route target, not as an include', () => {
  const main = source('main', 'group { include {} }\nrouting {\n  domain(example.org) -> include\n  fallback: include\n}\n', 'main');
  expect(input([main]).refusal).toBeNull();
  expect(templateImpact('global', main, [main], [], t).removedIncludes).toEqual([]);
});

it('reads a quoted group as its own group when listing what a template creates and keeps', () => {
  const main = source('main', "group {\n  'proxy' { filter: name(hk-01) }\n}\n", 'main');
  expect(templateImpact('single', main, [main], [], t)).toEqual({
    created: [
      {name: 'proxy', label: 'Proxy'},
      {name: 'auto', label: 'Automatic'}
    ],
    reused: [],
    collisions: [],
    removedIncludes: [],
    keptScope: []
  });
  expect(templateImpact('bypass', main, [main], [], t).reused).toEqual([{name: "'proxy'", pinned: true}]);
});

it('opens the routing list on the simple view unless the link names a view or points at a rule', () => {
  expect(ruleViewMode('')).toBe('simple');
  expect(ruleViewMode('tab=list')).toBe('simple');
  expect(ruleViewMode('view=advanced')).toBe('advanced');
  for (const query of ['tab=list&rule=r1', 'edit=r1', 'add=domain%3Aexample.org', 'held=1']) expect(ruleViewMode(query)).toBe('advanced');
  expect(ruleViewMode('rule=r1&view=simple')).toBe('simple');
});

it('offers the DNS split while no file has a dns block, and writes it only when asked', () => {
  const main = source('main', 'group {\n  proxy { policy: min_moving_avg }\n}\nrouting {\n  fallback: proxy\n}\n', 'main');
  const {plain, withDns} = templateWrites('bypass', main, [main], t);
  expect(plain.after).not.toContain('dns {');
  expect(withDns).not.toBeNull();
  expect(withDns!.after.startsWith(plain.after.replace(/\n$/, ''))).toBe(true);
  for (const line of [
    'dns {',
    "    cloudflare: 'tls://1.1.1.1:853'",
    "    alidns: 'udp://223.5.5.5:53'",
    '      qname(geosite:cn) -> alidns',
    '      fallback: cloudflare'
  ])
    expect(withDns!.diff).toContainEqual({kind: 'add', text: line});
});

it('leaves DNS alone when any loaded file has a dns block', () => {
  const main = source('main', 'routing {\n  fallback: direct\n}\n', 'main');
  const dns = source('dns', "dns {\n  upstream {\n    google: 'udp://8.8.8.8:53'\n  }\n}\n");
  const {plain, withDns} = templateWrites('global', main, [main, dns], t);
  expect(withDns).toBeNull();
  expect(plain.after).not.toContain('dns {');
});

import {hookHarness} from '../../store/testHelpers';
import {useRuleTemplates} from './useRuleTemplates';
import {capabilities, version} from '../../../mock/fixtures';
vi.mock('react', async original => ({...(await original<typeof import('react')>()), ...hookHarness.hooks}));
vi.mock('../../store', () => ({
  useCapabilities: () => ({data: capabilities}),
  useVersion: () => ({data: version}),
  useSectionConfig: () => ({data: {sources: [templateSource]}}),
  useNodes: () => ({data: []}),
  useConfigEditor: () => ({busy: null, apply: templateApply}),
  refetchAll: vi.fn()
}));
vi.mock('../../store/config', () => ({useCompleteness: () => () => true}));
vi.mock('../shared/useOfflineFix', () => ({useOfflineFix: () => ({fix: null})}));
vi.mock('../../shell/draft', () => ({
  useDraftGuard: (...args: unknown[]) => {
    draftGuard(...args);
    return {clear: clearDraft};
  }
}));
vi.mock('../../ui/ui', async original => ({...(await original<typeof import('../../ui/ui')>()), toast: vi.fn()}));
vi.mock('../../i18n', async original => ({...(await original<typeof import('../../i18n')>()), useT: () => t, useLang: () => 'en'}));
const draftGuard = vi.hoisted(() => vi.fn());
const clearDraft = vi.hoisted(() => vi.fn());
const templateApply = vi.hoisted(() => vi.fn(async () => ({result: {}})));
const templateSource = source('main', writeTemplate('', 'bypass', [], {t}), 'main');
it('guards a template choice across tab queries and clears it only on discard or successful apply', async () => {
  hookHarness.reset();
  draftGuard.mockClear();
  clearDraft.mockClear();
  const go = vi.fn();
  const read = (query = '') => hookHarness.render(() => useRuleTemplates({go, query}));
  read().select('global');
  expect(read('tab=dns').selected).toBe('global');
  expect(read().selected).toBe('global');
  expect(draftGuard).toHaveBeenLastCalledWith(true, expect.any(Function), 'rule.templates');
  const discard = draftGuard.mock.lastCall![1] as () => void;
  discard();
  expect(read().selected).toBe('bypass');
  read().select('global');
  read().open();
  await read().confirm();
  expect(templateApply).toHaveBeenCalledOnce();
  expect(clearDraft).toHaveBeenCalledOnce();
});
