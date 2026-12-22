import {describe, expect, it} from 'vitest';
import type {Node, Provider} from '../../../api/model';
import {nodeFixtures} from '../../../../mock/fixtures';
import {groupFilterDraft, groupFilterTexts, newGroupFilter} from '../../../dae/groupConditions';
import {readGroupEntries, writeGroupEntry} from '../../../dae/groups';
import {compileFilters} from '../../../dae/groupFilters';
import {flagChoices, regionFlag} from '../../../dae/flags';
import {allRegions, regions} from '../../../dae/regions';
import {flagForName} from '../../shared/countryFlags';
import {regionGroups} from '../../../dae/templates';
import {
  advancedFilter,
  editMembership,
  includeChoices,
  includeMatches,
  selectedIncludeLabels,
  retainedIncludes,
  recogniseInclude,
  regionFilters,
  selectedIncludes,
  setIncludes,
  includesEveryNode,
  setEveryNode,
  noNodes
} from './groupIncludes';

const hk = regionFilters.find(region => region.id === 'HK')!.filter;
const cn = regionFilters.find(region => region.id === 'CN')!.filter;
describe('visual group includes', () => {
  it('uses the flag picker region vocabulary and locale names', () => {
    const everyFlag = allRegions.map(([id]) => ({name: `${regionFlag(id)} 01`}) as Node);
    for (const locale of ['en', 'zh-TW', 'zh-CN']) {
      const flags = flagChoices(locale);
      const choices = includeChoices([], everyFlag, [], locale).region;
      expect(choices.map(choice => choice.id)).toEqual(allRegions.map(([id]) => id));
      for (const choice of choices) expect(choice.label).toBe(flags.find(flag => flag.id === choice.id)!.label);
      for (const [id] of regions) expect(flagForName(id + ' 01')).toBe(regionFlag(id));
    }
  });
  it('lists the regions with nodes and the selected ones, in list order', () => {
    const nodes = ['🇰🇿 Almaty 01', 'JP 01', '🇦🇸 01', 'AS plan', 'no region'].map(name => ({name}) as Node);
    const ids = (filters: string[]) => includeChoices(filters, nodes, [], 'en').region.map(region => region.id);
    expect(ids([])).toEqual(['JP', 'KZ', 'AS']);
    expect(includeChoices([], [], [], 'en').region).toEqual([]);
    // A selected region with no nodes stays, so it can be unticked.
    expect(ids(setIncludes([], 'region', ['HK']))).toEqual(['HK', 'JP', 'KZ', 'AS']);
    expect(ids(setIncludes([], 'region', ['FR', 'PW']))).toEqual(['JP', 'FR', 'KZ', 'AS', 'PW']);
  });
  it('recognises template regions, exact lists and leaves compound filters advanced', () => {
    for (const group of regionGroups) expect(recogniseInclude(group.lines[0].slice(8))).toEqual({kind: 'region', values: [group.name.toUpperCase()]});
    expect(recogniseInclude("name( '香港 01', node-2 )")).toEqual({kind: 'node', values: ['香港 01', 'node-2']});
    expect(recogniseInclude('subtag("paid", backup)')).toEqual({kind: 'subscription', values: ['paid', 'backup']});
    for (const filter of ["subtag(paid) && !name(keyword: 'slow')", '!name(block)', "group('')", 'group(auto) && name(x)', "name(regex: 'custom')"])
      expect(recogniseInclude(filter)).toBeNull();
  });

  it('saves mixed filters without changing any source bytes, including comments and compact entries', () => {
    for (const source of [
      `# before\ngroup {\n  g {\n    filter: ${hk} # region\n    filter: subtag( 'paid', backup )\n    filter: name("香港 01", node-2)\n    filter: subtag(paid) && !name(keyword: 'slow')\n    policy: select\n    default: 'node-2'\n  }\n}\n`,
      'group { g { filter: name(a) policy: select } }\n'
    ]) {
      const entry = readGroupEntries(source)[0];
      let filters = entry.filters;
      for (const kind of ['region', 'subscription', 'node', 'group'] as const) filters = setIncludes(filters, kind, selectedIncludes(filters, kind));
      expect(writeGroupEntry(source, 'g', {...entry, filters})).toBe(source);
    }
  });

  it('changes only the selected kind, preserves untouched text and appends one filter per addition', () => {
    const advanced = "subtag(paid) && !name(keyword: 'slow')";
    const original = [advanced, hk, 'name( \'old\', "kept" )', 'subtag( paid )'];
    const changed = setIncludes(original, 'node', ['kept', '新節點']);
    expect(changed).toEqual([advanced, hk, 'name("kept")', 'subtag( paid )', "name('新節點')"]);
    expect(setIncludes(changed, 'region', ['CN'])).toEqual([advanced, 'name("kept")', 'subtag( paid )', "name('新節點')", cn]);
    expect(setIncludes(changed, 'subscription', ['paid', 'second tag'])).toEqual([...changed, "subtag('second tag')"]);
    const source = writeGroupEntry('group {\n}\n', 'g', {filters: changed, policy: 'select'});
    expect(readGroupEntries(source)[0].filters).toEqual(changed);
    expect(source.split('\n').filter(line => line.includes('filter:'))).toHaveLength(changed.length);
  });

  it('unions choices, intersects compound terms and handles template case flags and exclusions', () => {
    const nodes = ['香港 01', 'HK 02', 'JP 01', '中国上海', 'china 01', '中国香港', 'CN2 回国 HK'].map(name => ({name, subscription_tag: null}));
    expect(nodes.filter(compileFilters([cn])).map(node => node.name)).toEqual(['中国上海', 'china 01']);
    const filters = setIncludes(setIncludes([], 'region', ['HK', 'CN']), 'node', ['JP 01']);
    expect(nodes.filter(compileFilters(filters))).toHaveLength(nodes.length);
    expect(compileFilters(["name(keyword: 'HK') && !name(keyword: '02')"])(nodes[1])).toBe(false);
  });

  it('keeps untouched filter lines and comments in place when removing an earlier selection', () => {
    const source = `group {\n  g {\n    filter: ${hk}\n    check_url: 'https://example.com'\n\tfilter:  subtag( 'paid' ) # subscription\n    filter: name("kept") # node\n    policy: select\n  }\n}\n`;
    const entry = readGroupEntries(source)[0];
    const filters = setIncludes(entry.filters, 'region', []);
    expect(writeGroupEntry(source, 'g', {...entry, filters})).toBe(source.replace(`    filter: ${hk}\n`, ''));
    const added = setIncludes(filters, 'node', ['kept', 'new']);
    expect(writeGroupEntry(source, 'g', {...entry, filters: added})).toBe(
      source.replace(`    filter: ${hk}\n`, '').replace('    policy:', '    filter: name(new)\n    policy:')
    );
  });

  it('counts matches and retains absent names and subscription tags as selectable values', () => {
    const {nodes} = nodeFixtures(0, true);
    const choices = includeChoices(['subtag(missing)', "name('offline node')"], nodes, [], 'en', ['unfetched']);
    expect(choices.region.find(region => region.id === 'HK')?.count).toBe(nodes.filter(compileFilters([hk])).length);
    expect(choices.subscription).toContainEqual({id: 'unfetched', label: 'unfetched', count: 0, disabled: false});
    expect(choices.subscription).toContainEqual({id: 'missing', label: 'missing', count: 0, disabled: false});
    expect(choices.node).toContainEqual({id: 'offline node', label: 'offline node', count: 0, sources: [], disabled: false});
    const shared = ['1', '2'].map(id => ({...nodes[0], id, name: 'shared'}));
    const subscriptions = new Map([
      ['1', 'Alpha'],
      ['2', 'Beta']
    ]);
    expect(includeChoices([], shared, [], 'en', [], true, subscriptions).node).toEqual([
      {id: 'shared', label: 'shared', count: 2, sources: ['Alpha', 'Beta'], disabled: false}
    ]);
    expect(setIncludes([], 'node', ["O'Hare"])).toEqual([]);
  });
});

it("names a card's selected includes as the full choices do", () => {
  const {nodes} = nodeFixtures(120, true);
  const providers = [{id: 'p', kind: 'subscription', name: 'Harbor Co'}] as Provider[];
  const owned = nodes.map(node => ({...node, subscription_tag: 'harbor', provider_id: 'p'}));
  for (const filters of [[], [hk], [hk, 'subtag(harbor)', 'subtag(missing)'], [regionFilters.find(region => region.id === 'JP')!.legacy[0], 'name(x)']]) {
    const full = includeChoices(filters, owned, providers, 'en');
    const named = selectedIncludeLabels(filters, owned, providers, 'en');
    expect([...named.regions]).toEqual(
      selectedIncludes(filters, 'region').map(id => {
        const choice = full.region.find(region => region.id === id)!;
        return [id, {label: choice.label, count: choice.count}];
      })
    );
    expect([...named.subscriptions]).toEqual(selectedIncludes(filters, 'subscription').map(id => [id, full.subscription.find(item => item.id === id)!.label]));
  }
});

it('warns only about removed selections retained by another filter', () => {
  const {nodes} = nodeFixtures(120, true);
  const before = [hk, 'subtag(harbor)'];
  const selected = nodes.filter(node => node.subscription_tag === 'harbor' && compileFilters([hk])(node)).map(node => node.name);
  expect(retainedIncludes(before, ['subtag(harbor)'], nodes)).toEqual(selected);
  expect(retainedIncludes(before, before, nodes)).toEqual([]);
  expect(retainedIncludes([hk], [], nodes)).toEqual([]);
  expect(retainedIncludes(before, ['name(missing)'], nodes)).toEqual([]);
});

it('matches explicit demo names and case-insensitive region tokens', () => {
  const {nodes} = nodeFixtures(0, true);
  const expected: Record<string, string[]> = {HK: ['hk-01', 'hk-02'], JP: ['jp-01'], SG: ['sg-01'], US: ['us-01'], TW: [], KR: []};
  for (const [id, names] of Object.entries(expected))
    expect(
      nodes.filter(compileFilters(setIncludes([], 'region', [id]))).map(node => node.name),
      id
    ).toEqual(names);
  const names = ['hk-01', 'HK 01', 'AUS 01', 'CN2 回国 HK', 'us-01', 'US 01', 'jp-01', 'tw-01', 'sg-01', 'kr-01', 'shk-01', 'HK01', '中国香港', '中国上海'];
  const realistic = names.map(name => ({name, subscription_tag: null}));
  for (const [id, wanted] of Object.entries({
    HK: ['hk-01', 'HK 01', 'CN2 回国 HK', '中国香港'],
    US: ['us-01', 'US 01'],
    AU: ['AUS 01'],
    JP: ['jp-01'],
    TW: ['tw-01'],
    SG: ['sg-01'],
    KR: ['kr-01'],
    CN: ['中国上海']
  }))
    expect(
      realistic.filter(compileFilters(setIncludes([], 'region', [id]))).map(node => node.name),
      id
    ).toEqual(wanted);
});

it('preserves every legacy template until that selection is removed', () => {
  for (const group of regionGroups) {
    const legacy = group.lines[0].slice(8);
    const source = `group {\n  g {\n\tfilter:  ${legacy} # keep\n    policy: select\n  }\n}\n`;
    const filters = setIncludes([legacy], 'region', [group.name.toUpperCase()]);
    expect(writeGroupEntry(source, 'g', {filters, policy: 'select'})).toBe(source);
    expect(setIncludes(filters, 'node', ['new'])).toEqual([legacy, 'name(new)']);
  }
});

it('removing the last explicit selection leaves no members', () => {
  const {nodes} = nodeFixtures(0, true);
  const filters = setIncludes(['name(hk-01)', ''], 'node', []);
  expect(nodes.filter(compileFilters(filters)).map(node => node.name)).toEqual([]);
  expect(nodes.filter(compileFilters(setIncludes(filters, 'node', ['jp-01']))).map(node => node.name)).toEqual(['jp-01']);
});

it('does not count untouched region members when removing a subscription', () => {
  const {nodes: fixture} = nodeFixtures(0, true);
  const nodes = fixture.map(node => ({...node, subscription_tag: node.name === 'jp-01' ? 'paid' : null}));
  expect(retainedIncludes([hk, 'subtag(paid)'], [hk], nodes)).toEqual([]);
  nodes[0].subscription_tag = 'paid';
  expect(retainedIncludes([hk, 'subtag(paid)'], [hk], nodes)).toEqual(['hk-01']);
});

it('turns every-node off to an empty set or the remaining selections', () => {
  const {nodes} = nodeFixtures(0, true);
  for (const filters of [[], ['!name(direct, block)']]) {
    expect(includesEveryNode(filters)).toBe(true);
    const off = setEveryNode(filters, false);
    expect(off).toEqual([noNodes]);
    expect(nodes.filter(compileFilters(off)).map(node => node.name)).toEqual([]);
    expect(includesEveryNode(off)).toBe(false);
    expect(nodes.filter(compileFilters(setEveryNode(off, true))).map(node => node.name)).toEqual(['hk-01', 'hk-02', 'sg-01', 'jp-01', 'us-01', 'relay']);
  }
  const off = setEveryNode(['!name(direct, block)', hk], false);
  expect(nodes.filter(compileFilters(off)).map(node => node.name)).toEqual(['hk-01', 'hk-02']);
});

it('uses the original legacy region when counting retained removed members', () => {
  const legacy = regionGroups.find(group => group.name === 'hk')!.lines[0].slice(8);
  const nodes = nodeFixtures(0, true).nodes.map(node => ({...node, subscription_tag: 'paid'}));
  expect(retainedIncludes([legacy, 'subtag(paid)'], ['subtag(paid)'], nodes)).toEqual([]);
});

it('documents legacy case sensitivity and substring matches without rewriting them', () => {
  const names = ['hk-01', 'HK 01', 'AUS 01', 'CN2 回国 HK'];
  const nodes = names.map(name => ({name, subscription_tag: null}));
  const legacy = (id: string) => regionGroups.find(group => group.name === id)!.lines[0].slice(8);
  expect(nodes.filter(compileFilters([legacy('hk')])).map(node => node.name)).toEqual(['HK 01', 'CN2 回国 HK']);
  expect(nodes.filter(compileFilters([legacy('us')])).map(node => node.name)).toEqual(['AUS 01']);
  const removed = setIncludes([legacy('hk')], 'region', []);
  expect(setIncludes(removed, 'region', ['HK'])).toEqual([hk]);
  expect(setIncludes([legacy('hk'), noNodes], 'region', ['HK'])).toEqual([legacy('hk'), noNodes]);
});

it('edits nested groups visually while preserving untouched tokens and legacy pipe lists', () => {
  const filters = [`group( "auto", 'hk|jp', sg )`, 'name(hk-01)'];
  expect(recogniseInclude(filters[0])).toEqual({kind: 'group', values: ['auto', 'hk', 'jp', 'sg']});
  expect(setIncludes(filters, 'group', ['auto', 'hk', 'jp', 'sg'])).toBe(filters);
  expect(setIncludes(filters, 'group', ['auto', 'jp', 'sg', 'new group'])).toEqual(['group("auto", jp, sg)', 'name(hk-01)', "group('new group')"]);
  expect(recogniseInclude("group('hk,jp')")).toEqual({kind: 'group', values: ['hk', 'jp']});
  expect(setIncludes(["group('hk,jp')"], 'group', ['jp'])).toEqual(['group(jp)']);
  const source = `group {\n  proxy {\n    filter: ${filters[0]} # keep\n    filter: name(hk-01)\n    policy: select\n  }\n}\n`;
  expect(writeGroupEntry(source, 'proxy', {filters: setIncludes(filters, 'group', ['auto', 'hk', 'jp', 'sg']), policy: 'select'})).toBe(source);
  expect(setIncludes(['group(hk)'], 'group', [])).toEqual([noNodes]);
  expect(setIncludes([], 'group', ['hk|jp', 'hk,jp', "O'Hare"])).toEqual([]);
});

// The standard region lines written before a region's flag counted as one of its aliases.
const unflaggedHk = String.raw`name(regex: '(?i)(?:^|[^a-z0-9])hk(?:[^a-z0-9]|$)|(?:^|[^a-z0-9])hkg(?:[^a-z0-9]|$)|(?:^|[^a-z0-9])hongkong(?:[^a-z0-9]|$)|(?:^|[^a-z0-9])hong kong(?:[^a-z0-9]|$)|香港|港')`;
const unflaggedIn = String.raw`name(regex: '(?i)(?:^|[^a-z0-9])in(?:[^a-z0-9]|$)|(?:^|[^a-z0-9])ind(?:[^a-z0-9]|$)|(?:^|[^a-z0-9])india(?:[^a-z0-9]|$)|(?:^|[^a-z0-9])mumbai(?:[^a-z0-9]|$)|(?:^|[^a-z0-9])bom(?:[^a-z0-9]|$)|印度|孟買|孟买')`;
const unflaggedCn = String.raw`name(regex: '(?i)回国|回國|中国|中國|大陆|大陸|(?:^|[^A-Za-z])(?:China|Mainland|CN)(?:[^A-Za-z]|$)') && !name(regex: '(?i)香港|澳门|澳門|台湾|台灣|臺灣|(?:^|[^A-Za-z])(?:HK|MO|TW)(?:[^A-Za-z]|$)|Hong ?Kong|Macau|Macao|Taiwan')`;
describe('region flags', () => {
  const named = (filter: string, name: string) => compileFilters([filter])({name} as Node);
  it.each([
    ['HK', '🇭🇰-家宽-倍率'],
    ['US', '🇺🇸 LA 01'],
    ['JP', '🇯🇵'],
    ['IN', '🇮🇳 01'],
    ['CN', '🇨🇳 01'],
    ['KZ', '🇰🇿 01'],
    ['AT', '🇦🇹'],
    ['PK', '🇵🇰-01'],
    ['AS', '🇦🇸 01']
  ])('selects %s by a flag-only name', (id, name) => {
    const filter = regionFilters.find(region => region.id === id)!.filter;
    expect(named(filter, name)).toBe(true);
    expect(named(filter, name.replace(/\p{Regional_Indicator}+/u, '🇽🇽'))).toBe(false);
    expect(includeChoices([filter], [{name} as Node], [], 'en').region.find(region => region.id === id)!.count).toBe(1);
  });
  it('gives a region with no alias only its flag', () => {
    const as = regionFilters.find(region => region.id === 'AS')!;
    expect(as.filter).toBe(`name(regex: '(?i)${regionFlag('AS')}')`);
    expect(as.legacy).toEqual([]);
    for (const text of ['AS', 'as 01', 'Node as backup']) expect(compileFilters([as.filter])({name: text} as Node)).toBe(false);
  });
  it('writes the flag into every standard region filter and template group', () => {
    for (const {id, filter} of regionFilters) if (id !== 'CN') expect(named(filter, `${regionFlag(id)} 01`), id).toBe(true);
    for (const group of regionGroups) {
      expect(named(group.lines[0].slice(8), `${group.flag}-01`), group.name).toBe(true);
      expect(named(group.unflagged!, `${group.flag}-01`), group.name).toBe(false);
    }
  });
  it.each([
    ['HK', unflaggedHk],
    ['IN', unflaggedIn],
    ['CN', unflaggedCn],
    ['HK', "name(regex: '港|HK|Hong Kong|HongKong')"],
    ['US', "name(regex: '美|US|United States|America')"]
  ])('still recognises the earlier %s line %#', (id, line) => {
    expect(recogniseInclude(line)).toEqual({kind: 'region', values: [id]});
    // An old line stays as written until its region is deselected.
    expect(setIncludes([line, 'name(x)'], 'region', [id])).toEqual([line, 'name(x)']);
    expect(setIncludes([line], 'region', [])).toEqual([noNodes]);
  });
  it('recognises every current and earlier template line as its region', () => {
    for (const group of regionGroups)
      for (const line of [group.lines[0], group.unflagged!])
        expect(recogniseInclude(line.slice(8)), `${group.name}: ${line}`).toEqual({kind: 'region', values: [group.name.toUpperCase()]});
  });
});

it('counts the kept legacy region and its replacement from the same explicit matches', () => {
  const nodes = nodeFixtures(0, true).nodes;
  const legacy = regionFilters.find(region => region.id === 'HK')!.legacy[0];
  for (const [filters, expected] of [
    [[legacy], []],
    [[hk], ['hk-01', 'hk-02']],
    [
      [legacy, hk],
      ['hk-01', 'hk-02']
    ]
  ] as Array<[string[], string[]]>) {
    const matches = includeMatches(filters, nodes);
    expect(matches.selected.map(node => node.name)).toEqual(expected);
    expect(matches.regions.get('HK')!.map(node => node.name)).toEqual(expected);
    const choices = includeChoices(filters, nodes, [], 'en');
    expect(choices.region.find(region => region.id === 'HK')!.count).toBe(expected.length);
    expect(choices.matchedNodes.map(node => node.name)).toEqual(expected);
  }
  const demo = nodeFixtures(120, true).nodes;
  const demoNames = [
    '香港 01 IPLC',
    '香港 02 解鎖',
    '香港 03 0.5x',
    '香港 04',
    '香港 05 0.5x',
    '香港 06',
    '香港 07 0.5x',
    '香港 08',
    '香港 09 2x',
    '香港 10 IPLC',
    '香港 11 IPLC',
    '香港 12 BGP'
  ];
  expect(includeMatches([legacy], demo).selected.map(node => node.name)).toEqual(demoNames);
  expect(includeMatches([hk], demo).selected.map(node => node.name)).toEqual(['hk-01', 'hk-02', ...demoNames]);
  const realistic = ['hk-01', 'HK 01', 'AUS 01', 'CN2 回国 HK'].map(name => ({...nodes[0], name}));
  expect(includeMatches([legacy], realistic).selected.map(node => node.name)).toEqual(['HK 01', 'CN2 回国 HK']);
  expect(includeMatches([hk], realistic).selected.map(node => node.name)).toEqual(['hk-01', 'HK 01', 'CN2 回国 HK']);
});

it.each([
  ['quick region', hk, false, false],
  ['hand-written regex', "name(regex: '^custom')", false, true],
  ['group include', 'group(auto)', false, false],
  ['explicit advanced', 'name(kept)', true, true],
  ['explicit advanced group include', 'group(auto)', true, false]
] as const)('classifies %s filters', (_name, source, advanced, expected) => {
  expect(advancedFilter(groupFilterDraft(source, advanced))).toBe(expected);
});

it.each([
  {name: 'adds a quick value', sources: ['name(kept)'], selected: ['kept', 'new'], expected: ['name(kept)', 'name(new)']},
  {name: 'removes a quick value', sources: ['name(old, kept)'], selected: ['kept'], expected: ['name(kept)']},
  {
    name: 'keeps an advanced filter in position',
    sources: ['name(kept)', "name(regex: '^custom')", 'name(old)'],
    selected: ['kept', 'new'],
    expected: ['name(kept)', "name(regex: '^custom')", 'name(new)']
  },
  {name: 'drops a new placeholder beside advanced text', sources: ['name(old)', "name(regex: '^custom')"], selected: [], expected: ["name(regex: '^custom')"]},
  {name: 'keeps a new placeholder without advanced text', sources: ['name(old)'], selected: [], expected: [noNodes]},
  {name: 'keeps a new placeholder beside an unfinished advanced filter', sources: ['name(old)'], selected: [], unfinished: true, expected: [noNodes, '']},
  {name: 'keeps an existing placeholder', sources: [noNodes, "name(regex: '^custom')"], selected: [], expected: [noNodes, "name(regex: '^custom')"]}
])('$name', ({sources, selected, expected, unfinished}) => {
  const filters = sources.map(source => groupFilterDraft(source));
  if (unfinished) filters.push(newGroupFilter());
  const original = structuredClone(filters);
  const result = editMembership(filters, values => setIncludes(values, 'node', selected));
  expect(groupFilterTexts(result)).toEqual(expected);
  for (const filter of filters.filter(advancedFilter)) expect(result.find(item => item.id === filter.id)).toBe(filter);
  if (sources.includes(noNodes)) expect(result.find(item => item.source === noNodes)).toBe(filters.find(item => item.source === noNodes));
  expect(filters).toEqual(original);
});
