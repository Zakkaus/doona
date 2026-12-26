import type {Key, Rewording} from '../i18n';

// The one list of palettes, in menu order. The type, the appearance menu, the stored-value check and the first-paint
// script (vite.config.ts injects the ids into tools/stamp.js) all read it. An id is `family/flavour`, the two data
// attributes src/ui/styles/palettes/<family>.css keys on. Each entry pairs the light variant with a dark one;
// consecutive entries with the same group share a menu section; the palettes alone in their family close the list under Other. An optional `words` map has the translator read the palette's own key in place of a catalogue key while the
// palette is on.
export const palettes = [
  {id: 'rose-pine/main', group: 'palette.rosePine', label: 'palette.rosePine'},
  {id: 'rose-pine/moon', group: 'palette.rosePine', label: 'palette.moon'},
  {id: 'catppuccin/frappe', group: 'palette.catppuccin', label: 'palette.frappe'},
  {id: 'catppuccin/macchiato', group: 'palette.catppuccin', label: 'palette.macchiato'},
  {id: 'catppuccin/mocha', group: 'palette.catppuccin', label: 'palette.mocha'},
  {id: 'arco/arco', group: 'palette.bytedance', label: 'palette.arco'},
  {id: 'semi/semi', group: 'palette.bytedance', label: 'palette.semi'},
  {id: 'glass/glass', group: 'palette.glassName', label: 'palette.liquid', desc: 'palette.chromiumOnly'},
  {id: 'glass/clear', group: 'palette.glassName', label: 'palette.glassName'},
  {id: 'glass/frosted', group: 'palette.glassName', label: 'palette.frosted'},
  {id: 'glass/tinted', group: 'palette.glassName', label: 'palette.tinted'},
  {id: 'nord/nord', group: 'palette.other', label: 'palette.nord'},
  {id: 'kary/kary', group: 'palette.other', label: 'palette.kary'},
  {id: 'antd/antd', group: 'palette.other', label: 'palette.antd'},
  {
    id: 'qiangguo/qiangguo',
    group: 'palette.other',
    label: 'palette.qiangguo',
    words: {
      'lifecycle.running': 'palette.qiangguoGood',
      'ui.unavailable': 'palette.qiangguoBad',
      'lifecycle.degraded': 'palette.qiangguoBad',
      'conn.state.failed': 'palette.qiangguoFailed',
      'dns.outcome.failed': 'palette.qiangguoFailed',
      'flow.v.failed': 'palette.qiangguoFailed',
      'lifecycle.failed': 'palette.qiangguoFailed',
      'nodes.status.error': 'palette.qiangguoFailed',
      'obs.failures': 'palette.qiangguoFailed',
      'ov.failed': 'palette.qiangguoFailed',
      'ov.v.failed': 'palette.qiangguoFailed',
      'widgets.missing.failed': 'palette.qiangguoFailed',
      'widgets.failures': 'palette.qiangguoFailedCount',
      'dns.chart.failureRate': 'palette.qiangguoFailureRate',
      'nav.logs': 'palette.qiangguoLogs',
      'lifecycle.starting': 'palette.qiangguoStarting',
      'lifecycle.reloading': 'palette.qiangguoReloading',
      'lifecycle.draining': 'palette.qiangguoDraining',
      'lifecycle.suspended': 'palette.qiangguoSuspended',
      'shell.backend.offline': 'palette.qiangguoOffline',
      'conn.state.blocked': 'palette.qiangguoBlocked',
      'conn.state.unknown': 'palette.qiangguoUnknown',
      'widgets.notReported': 'palette.qiangguoUnknown',
      'widgets.staleBadge': 'palette.qiangguoStale',
      'widgets.stability': 'palette.qiangguoStability',
      'widgets.fastest': 'palette.qiangguoFastest',
      'widgets.notices': 'palette.qiangguoNotices',
      'widgets.usageMore': 'palette.qiangguoMore',
      'widgets.usageLess': 'palette.qiangguoLess',
      'nav.activity': 'palette.qiangguoSituation',
      'nav.overview': 'palette.qiangguoNation',
      'widgets.status': 'palette.qiangguoNation',
      'hub.traffic': 'palette.qiangguoWatch',
      'nav.connections': 'palette.qiangguoMasses',
      'nav.flows': 'palette.qiangguoSorting',
      'nav.events': 'palette.qiangguoIncidents',
      'hub.routing': 'palette.qiangguoDispatch',
      'nav.policies': 'palette.qiangguoPolicies',
      'nav.nodes': 'palette.qiangguoBelt',
      'nav.rules': 'palette.qiangguoRedHeads',
      'nav.config': 'palette.qiangguoTopDesign',
      'nav.settings': 'palette.qiangguoDepartments',
      'ov.status.datapathDegraded': 'palette.qiangguoPathDegraded',
      'ov.status.datapathFailed': 'palette.qiangguoPathFailed',
      'log.chart.errors': 'palette.qiangguoError',
      'log.level.error': 'palette.qiangguoError',
      'ui.error': 'palette.qiangguoError',
      'log.chart.peakErrors': 'palette.qiangguoPeakErrors',
      'log.level.warn': 'palette.qiangguoWarning',
      'ui.warning': 'palette.qiangguoWarning',
      'log.level.info': 'palette.qiangguoInfo',
      'log.level.debug': 'palette.qiangguoDebug',
      'log.level.trace': 'palette.qiangguoTrace',
      'ui.notice': 'palette.qiangguoNotice',
      'log.chart.title': 'palette.qiangguoLogTime',
      'ov.succeeded': 'palette.qiangguoDone',
      'flow.v.succeeded': 'palette.qiangguoDone',
      'conn.state.active': 'palette.qiangguoSteady',
      'ov.running': 'palette.qiangguoSteady',
      'conn.state.closed': 'palette.qiangguoClosed',
      'conn.state.dialing': 'palette.qiangguoDialing',
      'conn.state.routing': 'palette.qiangguoRouting',
      'conn.state.observed': 'palette.qiangguoObserved',
      'flow.v.cancelled': 'palette.qiangguoCancelled',
      'nodes.status.ok': 'palette.qiangguoSourceOk',
      'widgets.exit': 'palette.qiangguoExit',
      'act.mode': 'palette.qiangguoMode',
      'act.currentNode': 'palette.qiangguoOutpost',
      'widgets.outbounds': 'palette.qiangguoOutbounds',
      'act.traffic': 'palette.qiangguoGdp',
      'widgets.traffic': 'palette.qiangguoOutput',
      'widgets.speed': 'palette.qiangguoSpeed',
      'widgets.usageToday': 'palette.qiangguoToday',
      'widgets.usageDaily': 'palette.qiangguoDaily',
      'widgets.usageHours': 'palette.qiangguoHours',
      'widgets.usageYesterday': 'palette.qiangguoYesterday',
      'widgets.ranking': 'palette.qiangguoRanking',
      'act.active': 'palette.qiangguoOnDuty',
      'widgets.subscriptions': 'palette.qiangguoPapers',
      'widgets.resources': 'palette.qiangguoBudget',
      'dashboard.policyGroups': 'palette.qiangguoGrassroots',
      'widgets.nodeAvailability': 'palette.qiangguoEmployment',
      'dashboard.connectionOutbounds': 'palette.qiangguoMigration',
      'dashboard.dnsAnswers': 'palette.qiangguoOneVoice',
      'event.k.flowGap': 'palette.qiangguoFileLost',
      'event.k.operationUpdated': 'palette.qiangguoDeploy',
      'event.k.runtimeUpdated': 'palette.qiangguoNationNews',
      'event.k.generationChanged': 'palette.qiangguoNewDeal',
      'ov.v.failedRetained': 'palette.qiangguoFailedRetained',
      'policy.basis.failures': 'palette.qiangguoFailedInRow',
      'obs.trials.value': 'palette.qiangguoTrials',
      'theme.light': 'palette.qiangguoLight',
      'theme.dark': 'palette.qiangguoDark'
    }
  },
  {
    id: 'halloween/halloween',
    group: 'palette.other',
    label: 'palette.halloween',
    words: {
      'lifecycle.running': 'palette.halloweenGood',
      'ui.unavailable': 'palette.halloweenBad',
      'lifecycle.degraded': 'palette.halloweenBad',
      'theme.light': 'palette.halloweenLight',
      'theme.dark': 'palette.halloweenDark'
    }
  }
] as const satisfies ReadonlyArray<{id: `${string}/${string}`; group: Key; label: Key; desc?: Key; words?: Rewording}>;

export type PaletteId = (typeof palettes)[number]['id'];
export const DEFAULT_PALETTE: PaletteId = 'rose-pine/moon';

const ids: ReadonlySet<string> = new Set(palettes.map(palette => palette.id));
export function isPaletteId(value: string | null): value is PaletteId {
  return value !== null && ids.has(value);
}
export function paletteWords(id: PaletteId): Rewording | undefined {
  const palette = palettes.find(palette => palette.id === id)!;
  return 'words' in palette ? palette.words : undefined;
}
