import {holdsCredential} from '../api';
import {configManagement, type EngineConfig} from '../api/engines';
import {withCatalogue, type Key} from '../i18n';
import type {ComponentType} from 'react';
import {preloadable} from '../ui/preloadable';
import type {PageShape} from '../ui/PageSkeleton';
import {defaultDashboard} from './widgets/skeleton';
import {policyCards} from '../features/policies/skeleton';
import {trafficSkeleton} from '../features/connections/skeleton';
import {configSkeleton} from '../features/config/skeleton';
import {overviewSkeleton} from '../features/overview/skeleton';
import {connectionsTabs} from '../features/connections/nav';
import {flowsTabs} from '../features/flows/nav';
import {dnsCountersOffered, dnsLogTabs, dnsTabs} from '../features/shared/dnsNav';
import {allRuleTabs, rulesTabs} from '../features/rules/tabs';
import {nodesTabs} from '../features/nodes/tabs';
import {settingsTabs, settingsTabTitle} from '../features/settings/tabs';
import {ruleListSkeleton} from '../features/rules/skeleton';
import type {Capabilities} from '../api/model';
import {offered} from '../api/capabilities';
import {href, pickTab} from './route';
import type {PageProps, RoutePath} from './routes';
import {searchDialog} from './search/load';
import Home from '../ui/icons/Home';
import Link from '../ui/icons/Link';
import Share from '../ui/icons/Share';
import Data from '../ui/icons/Data';
import ListBulleted from '../ui/icons/ListBulleted';
import TextAlignLeft from '../ui/icons/TextAlignLeft';
import FileText from '../ui/icons/FileText';
import GlobeGrid from '../ui/icons/GlobeGrid';
import History from '../ui/icons/History';
import SpeedFast from '../ui/icons/SpeedFast';
import SettingsIcon from '../ui/icons/Settings';
import Shuffle from '../ui/icons/Shuffle';

// The tab row of a Skeleton, from the page's own tabs.
const tabKeys = (tabs: ReadonlyArray<{titleKey: Key}>) => tabs.map(tab => tab.titleKey);

function lazyPage(load: () => Promise<{default: ComponentType<PageProps>}>) {
  const page = preloadable<PageProps>(load);
  return {Page: page.Component, preload: page.preload};
}

// The default page is its own chunk. A tab that expects to be let in requests it beside the capabilities read the page
// waits for anyway: at once when it holds a bearer, and from startup once a tab without a profile is known to run the
// demo. Any other tab waits for the backend to accept it in warmAllPages, so the sign-in page fetches no page.
const activity = lazyPage(withCatalogue('activity', () => import('./widgets/Dashboard').then(m => ({default: m.Activity}))));
export const preloadActivity = () => void activity.preload().catch(() => undefined);
if (holdsCredential()) preloadActivity();

// The form the demo's sign-in page connects to a visitor's own backend with.
export const BackendConnect = preloadable<object>(
  withCatalogue('rest', () => import('../features/settings/BackendConnect').then(m => ({default: m.BackendConnect})))
).Component;

type Feature = {
  id: string;
  path: RoutePath;
  // hintKey: the question under a page title that tells similar pages apart.
  nav: {titleKey: Key; hintKey?: Key; Icon: typeof Home} | null;
  Page: ComponentType<PageProps>;
  preload: () => Promise<unknown>;
  // `intent` pages load on hover, focus or click only, not in the idle warm-up.
  warm?: 'intent';
  // The page works without a backend, so it renders before capabilities arrive and in place of the sign-in form.
  offline?: true;
  // The page renders before capabilities arrive and draws its own first-load state.
  early?: true;
  shortcut?: string;
  // What the page's Skeleton draws while its code or its capabilities load (PageSkeleton).
  skeleton: PageShape;
  // The same once the capabilities are known, for a part that only some backends draw.
  skeletonFor?: (capabilities: Capabilities) => PageShape;
  // The related page a link in the heading row leads to. The shell draws it, and already while the capabilities load, so
  // the hub's page links below it do not move under a pointer once they or the page's code arrive.
  headLink?: (capabilities: Capabilities | undefined, query: string) => {titleKey: Key; href: string; Icon: typeof Home} | null;
  requires: {resources?: ReadonlyArray<keyof Capabilities['resources']>};
};

const dnsHead: PageShape = [
  {tabs: tabKeys(dnsTabs(undefined))},
  {facts: 4},
  {
    cards: [
      [459, 498],
      [459, 463]
    ],
    columns: '2fr 1fr'
  }
];

// Without a log a line above the figures says why, and the outcomes come from honk's counters, which name more of them.
const dnsUnlogged = (counters: boolean): PageShape => [
  dnsHead[0],
  {toolbar: 1, height: [82, 86]},
  dnsHead[1],
  {
    cards: [
      [counters ? 543 : 459, 459],
      [counters ? 543 : 459, counters ? 547 : 459]
    ],
    columns: '2fr 1fr'
  }
];

const dnsClosing = {
  cards: [
    [330, 334],
    [330, 288]
  ],
  columns: '2fr 1fr'
} as const;
const dnsUnloggedClosing = {
  ...dnsClosing,
  cards: [
    [342, 346],
    [342, 288]
  ]
} as const;

// Before the capabilities arrive, startup cannot tell whether honk adds its counters card below the last block, so the
// last block stands for the rest of the page (typical), as the skeleton spec reads a last typical block. Once the
// capabilities are known the page is drawn exactly, with the counters card only where honk offers it.
const dnsSkeleton: PageShape = [...dnsHead, {...dnsClosing, typical: true}];

// Keyed by path in navigation order, so a new route without a page fails to compile.
const definitions = {
  activity: {
    shortcut: 'a',
    nav: {titleKey: 'nav.activity', Icon: SpeedFast},
    ...activity,
    // The default preset's cards in their cells; the page draws the saved layout's own (DashboardSkeleton) once its code is in.
    early: true,
    skeleton: [{dashboard: defaultDashboard}],
    requires: {}
  },
  overview: {
    skeleton: overviewSkeleton,
    shortcut: 'o',
    nav: {titleKey: 'nav.overview', hintKey: 'hint.overview', Icon: Home},
    ...lazyPage(withCatalogue('rest', () => import('../features/overview/Overview').then(m => ({default: m.Overview})))),
    requires: {resources: ['runtime']}
  },
  connections: {
    skeleton: [{tabs: tabKeys(connectionsTabs())}, ...trafficSkeleton],
    shortcut: 'c',
    nav: {titleKey: 'nav.connections', hintKey: 'hint.connections', Icon: Link},
    ...lazyPage(withCatalogue('rest', () => import('../features/connections/Connections').then(m => ({default: m.Connections})))),
    requires: {resources: ['connections']}
  },
  flows: {
    skeleton: [{tabs: tabKeys(flowsTabs(undefined))}, {toolbar: 3, end: 1}, {cards: [560], typical: true}],
    shortcut: 'f',
    nav: {titleKey: 'nav.flows', hintKey: 'hint.flows', Icon: Shuffle},
    ...lazyPage(withCatalogue('rest', () => import('../features/flows/Flows').then(m => ({default: m.Flows})))),
    requires: {resources: ['flows']}
  },
  dns: {
    skeleton: dnsSkeleton,
    // honk's counters card closes the statistics tab where it offers them.
    skeletonFor: (capabilities: Capabilities) => {
      const counters = dnsCountersOffered(capabilities);
      // Without the log's tabs the page has no statistics to say it in.
      const logged = capabilities.resources.dns_log.available || !dnsLogTabs(capabilities);
      const head = logged ? dnsHead : dnsUnlogged(counters);
      const closing = logged ? dnsClosing : dnsUnloggedClosing;
      return counters ? [...head, closing, {cards: [220], typical: true}] : [...head, closing];
    },
    shortcut: 'd',
    nav: {titleKey: 'nav.dns', hintKey: 'hint.dns', Icon: GlobeGrid},
    ...lazyPage(withCatalogue('rest', () => import('../features/dns/Dns').then(m => ({default: m.Dns})))),
    // The lists that decide how these queries are answered are a tab of the rules page.
    headLink: capabilities =>
      offered(capabilities?.resources, 'dns_rules', {whileLoading: true})
        ? {titleKey: 'rule.dnsTitle', href: href('rules', {tab: 'dns'}), Icon: ListBulleted}
        : null,
    requires: {resources: ['dns_query', 'dns_log', 'dns_cache']}
  },
  policies: {
    skeleton: [{toolbar: 3, end: 1, height: [32, 84]}, {line: 'body'}, ...policyCards],
    shortcut: 'p',
    nav: {titleKey: 'nav.policies', hintKey: 'hint.policies', Icon: Share},
    ...lazyPage(withCatalogue('rest', () => import('../features/policies/Policies').then(m => ({default: m.Policies})))),
    requires: {resources: ['groups', 'config']}
  },
  rules: {
    skeleton: [{tabs: tabKeys(allRuleTabs)}, ...ruleListSkeleton],
    shortcut: 'r',
    nav: {titleKey: 'nav.rules', hintKey: 'hint.rules', Icon: ListBulleted},
    ...lazyPage(withCatalogue('rest', () => import('../features/rules/Rules').then(m => ({default: m.Rules})))),
    // What the DNS rules lead to: the statistics of the queries they answer.
    headLink: (capabilities, query) => {
      const tabs = (capabilities ? rulesTabs(capabilities.resources) : allRuleTabs).map(tab => tab.id);
      return pickTab(query, tabs, tabs[0] ?? 'list') === 'dns' &&
        dnsLogTabs(capabilities) &&
        (['dns_log', 'dns_cache', 'dns_query'] as const).some(id => offered(capabilities?.resources, id, {whileLoading: true}))
        ? {titleKey: 'rule.dnsStats', href: href('dns', {tab: 'stats'}), Icon: GlobeGrid}
        : null;
    },
    requires: {resources: ['routing_trace', 'flows', 'rules', 'dns_rules']}
  },
  nodes: {
    skeleton: [
      {tabs: tabKeys(nodesTabs(undefined))},
      {toolbar: 2, height: [32, 72]},
      {cards: [224], grid: true, typical: true},
      {line: 'caption'},
      {toolbar: 4, height: [32, 132]},
      {table: 12}
    ],
    shortcut: 'n',
    nav: {titleKey: 'nav.nodes', hintKey: 'hint.nodes', Icon: Data},
    ...lazyPage(withCatalogue('rest', () => import('../features/nodes/Nodes').then(m => ({default: m.Nodes})))),
    requires: {resources: ['nodes', 'providers']}
  },
  config: {
    skeleton: configSkeleton,
    shortcut: 'e',
    nav: {titleKey: 'nav.config', hintKey: 'hint.config', Icon: FileText},
    ...lazyPage(withCatalogue('rest', () => import('../features/config/Config').then(m => ({default: m.Config})))),
    // The editor is the heaviest chunk.
    warm: 'intent',
    requires: {resources: ['config']}
  },
  events: {
    skeleton: [{toolbar: 3, end: 1, height: [32, 116]}, {table: 10}],
    shortcut: 'v',
    nav: {titleKey: 'nav.events', hintKey: 'hint.events', Icon: History},
    ...lazyPage(withCatalogue('rest', () => import('../features/events/Events').then(m => ({default: m.Events})))),
    requires: {resources: ['events']}
  },
  logs: {
    skeleton: [{column: [{toolbar: 3, height: [32, 84]}, {line: 'caption'}]}, {column: [{facts: 2, caption: true}, {cards: [[235, 271]]}]}, {table: 10}],
    shortcut: 'l',
    nav: {titleKey: 'nav.logs', hintKey: 'hint.logs', Icon: TextAlignLeft},
    ...lazyPage(withCatalogue('rest', () => import('../features/logs/Logs').then(m => ({default: m.Logs})))),
    requires: {resources: ['logs']}
  },
  settings: {
    skeleton: [
      {tabs: settingsTabs.map(tab => settingsTabTitle[tab])},
      // The runtime and geodata cards list what the backend offers, and the about card's text wraps with its version.
      {
        cards: [
          [286, 414],
          [490, 998],
          [549, 681],
          [334, 542],
          [102, 154]
        ],
        typical: [1, 2, 4]
      }
    ],
    shortcut: 's',
    nav: {titleKey: 'nav.settings', Icon: SettingsIcon},
    ...lazyPage(withCatalogue('rest', () => import('../features/settings/Settings').then(m => ({default: m.Settings})))),
    offline: true,
    requires: {}
  }
} as const satisfies Record<RoutePath, Omit<Feature, 'id' | 'path'>>;

export const features: ReadonlyArray<Feature> = Object.entries(definitions).map(([path, definition]) => ({
  id: path,
  path: path as RoutePath,
  ...definition
}));

// A failed warm-up is not an error; the click loads it again.
export function warmPage(id: string) {
  void features
    .find(feature => feature.id === id)
    ?.preload()
    .catch(() => undefined);
}
// Once the backend accepts the tab: the default page at once, then the search dialog and the other pages, one per idle
// slice, all started within one shared deadline however busy the page is. Later calls do nothing. The root's data-warm
// tells a reload when no chunk is in flight: pending until the backend answers, running, then done once every warmed
// chunk has arrived or failed, or skip when the backend turned the tab away and nothing warms. index.html starts it at pending.
const WARM_DEADLINE_MS = 3000;
let warming = false;
export function warmAllPages() {
  if (warming) return;
  warming = true;
  const root = document.documentElement;
  root.dataset.warm = 'running';
  const loads: Array<Promise<unknown>> = [activity.preload().catch(() => undefined)];
  const queue = [searchDialog.preload, ...features.filter(feature => feature.warm !== 'intent').map(feature => feature.preload)];
  const deadline = performance.now() + WARM_DEADLINE_MS;
  const schedule = (delay: number) => {
    if ('requestIdleCallback' in window) requestIdleCallback(next, {timeout: Math.max(0, deadline - performance.now())});
    else setTimeout(next, delay);
  };
  const next = () => {
    loads.push(queue.shift()!().catch(() => undefined));
    if (queue.length) schedule(250);
    else void Promise.all(loads).then(() => (root.dataset.warm = 'done'));
  };
  schedule(1000);
}
export function skipWarmUp() {
  if (!warming) document.documentElement.dataset.warm = 'skip';
}

export function navAvailable(path: string, capabilities: Capabilities | undefined, config: EngineConfig | null): boolean {
  if (path === 'config') {
    const management = configManagement(config, capabilities);
    if (management.export || management.import || management.revisions) return true;
  }
  const requires = features.find(feature => feature.path === path)?.requires;
  const resources = requires?.resources;
  return !capabilities || !resources || resources.some(key => capabilities.resources[key].available !== false);
}
