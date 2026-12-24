import {useEffect, useMemo, useState} from 'react';
import {
  pendingRules,
  useCapabilities,
  useSectionConfig,
  useFlows,
  useGroups,
  usePendingRules,
  useRules,
  useRuntimeSettings,
  wantsFlowDemand
} from '../../store';
import {pendingView} from '../shared/pending';
import {useApplyHeld} from '../shared/usePendingApply';
import {useLang, useT} from '../../i18n';
import type {RoutingRule} from '../../api/model';
import {conditionKinds} from '../../dae/groups';
import type {PageProps} from '../../shell/routes';
import {within} from '../../shell/route';
import {pauseRule, resumeRule, ruleAnchor, type PausedRule} from '../../dae/ruleText';
import {parseRuleSeed} from '../shared/link';
import {dictionaryView, distributionView, hitsCounted, pausedFor, type DictionaryView, type DistributionView} from './view';
import {offered} from '../../api/capabilities';
import {useMissing} from '../shared/MissingData';
import type {Missing} from '../shared/missing';
import {useRuleEditor, type RuleEditorModel} from './useRuleEditor';

const noDictionary: DictionaryView = {rows: [], caption: null, positions: [], positionSections: [], outbounds: [], outboundSections: null};
const noDistribution: DistributionView = {
  rows: [],
  choices: [],
  caption: null,
  coverage: null,
  droppedUnknown: false,
  empty: '',
  sourceHelp: {title: '', text: ''}
};
// The words and columns that differ between the routing list and the DNS lists.
type DictionaryCopy = {
  label: string;
  empty: string;
  target: string;
  placeholder: string;
  addHelp: string;
  // Routing rules can lock their outbound with `(must)` and count their hits in flow records; DNS rules do neither.
  must: boolean;
  hits: boolean;
  // A target that is a chain of stages gets a wider column.
  wideTarget?: boolean;
};
// What the rule dictionary renders: one list with its add and remove dialogs.
export type DictionaryModel = RuleEditorModel & {
  table: DictionaryView;
  copy: DictionaryCopy;
  // A list without `select` has no selection.
  selected?: string | null;
  select?: (row: string | null) => void;
  // The rule a link names, selected and revealed when the list opens and marked for a moment.
  landed?: string | null;
  held: ReturnType<typeof pendingView>;
  discard: (id: number) => void;
  // Writes every held rule, of every list, as the top bar's apply does.
  applyHeld?: () => void;
  // The list was opened to review the held rules, so their section takes focus.
  reviewHeld?: boolean;
  // An apply has already taken its copy of the held rules, so a discard now would still be written.
  applying: boolean;
  loading: boolean;
  error: Error | null;
  retry: () => void;
  openSource: (query: string) => void;
  // Each list edits a rule from its row.
  openEdit?: (id: string) => void;
  // Pauses the rule, or resumes a paused one.
  togglePause?: (id: string) => void;
  // Why no flow is counted, when recording is off.
  missing?: Missing;
};
export type RuleListModel = DictionaryModel & {
  kind: 'dictionary' | 'distribution';
  distribution: DistributionView;
  source: string;
  setSource: (source: string) => void;
};
// `simple` says the simple view is up, which shows no rule table, so the flows that count its hits are held, keeping what was read.
export function useRuleList({go, query}: PageProps, simple: boolean): RuleListModel {
  const t = useT();
  const lang = useLang();
  const resources = useCapabilities().data?.resources;
  const dictionary = offered(resources, 'rules', {whileLoading: false});
  const rules = useRules(dictionary);
  const flows = useFlows({}, offered(resources, 'flows', {whileLoading: true}), dictionary && simple);
  const groups = useGroups(dictionary && offered(resources, 'groups', {whileLoading: false}));
  // The sources are read wherever the configuration is, for the links to each rule's line; only writing needs `writable`.
  const readable = dictionary && offered(resources, 'config', {whileLoading: false});
  const canWrite = readable && resources?.config.writable === true;
  const config = useSectionConfig(readable);
  const retry = () => {
    config.refetch();
    rules.refetch();
  };
  const params = new URLSearchParams(query);
  const landed = params.get('rule');
  const reviewHeld = params.has('held');
  const [picked, setPicked] = useState<{landed: string | null; row: string | null}>({landed, row: landed});
  const selected = picked.landed === landed ? picked.row : landed;
  const [source, setSource] = useState('all');
  const paused = useMemo(() => pausedFor(config.data, rules.data?.generation_id), [config.data, rules.data?.generation_id]);
  // Only one of the two views renders, so only that one is projected.
  const table = useMemo(
    () =>
      dictionary
        ? dictionaryView(rules.data?.rules ?? [], rules.data?.generation_id, flows.data, config.data?.sources ?? [], groups.data ?? [], t, lang, paused)
        : noDictionary,
    [dictionary, rules.data, flows.data, config.data, groups.data, t, lang, paused]
  );
  const recorder = useRuntimeSettings(!(dictionary && simple) && (resources?.runtime_settings.available ?? false)).data?.recording?.flows;
  const distribution = useMemo(
    () => (dictionary ? noDistribution : distributionView(flows.data, source, t, lang, recorder)),
    [dictionary, flows.data, source, t, lang, recorder]
  );
  const missing = useMissing(
    'flows',
    dictionary ? !simple && !!rules.data && !hitsCounted(resources, recorder, wantsFlowDemand(resources)) : source === 'all' && flows.data?.flows.length === 0,
    dictionary ? t('rule.hitsSource') : undefined
  );
  // `add` prefills a new rule's condition; `edit`, which Connections links to, opens an existing rule.
  const seed = params.get('add');
  const edit = params.get('edit');
  const managedEdit = !!edit && table.rows.some(row => row.id === edit && row.modeManaged);
  useEffect(() => {
    if (managedEdit) go('activity', 'card=exit');
  }, [managedEdit, go]);
  const edited = edit && !managedEdit ? rules.data?.rules.find(rule => rule.rule_id === edit) : undefined;
  const parsedSeed = useMemo(() => parseRuleSeed(seed), [seed]);
  const editor = useRuleEditor<RoutingRule | PausedRule>({
    canWrite,
    list: rules.data,
    paused,
    config: config.data,
    retry,
    positions: table.positions,
    target: groups.data?.[0]?.name ?? 'direct',
    anchor: (source, rule) => ('anchor' in rule ? rule.anchor : ruleAnchor(source, rule)),
    kinds: conditionKinds,
    onClose: () => {
      // The link opened the rule table; dropping its params keeps the table rather than falling back to the simple view.
      if (seed || edit) go('rules', within(query, {add: null, edit: null, view: params.get('view') ?? 'advanced'}));
    },
    link: edit
      ? {key: `edit:${edit}`, open: edited ? {kind: 'edit', rule: edited, outbound: edited.outbound ?? '', must: edited.must} : null}
      : {key: seed, open: parsedSeed && {kind: 'add', preset: parsedSeed}}
  });
  const held = usePendingRules();
  const applyHeld = useApplyHeld();
  return {
    ...editor.model,
    kind: dictionary ? ('dictionary' as const) : ('distribution' as const),
    table,
    copy: {
      label: t('rule.listTitle'),
      empty: t('rule.dictionaryEmpty'),
      target: t('ui.outbound'),
      placeholder: 'domain(geosite:netflix)',
      addHelp: t('rule.addHelp'),
      must: true,
      hits: true
    },
    distribution,
    missing,
    source,
    setSource,
    selected,
    select: (row: string | null) => setPicked({landed, row}),
    landed,
    held: pendingView(held.rules, 'routing', held.failure, config.data?.sources ?? [], t),
    discard: (id: number) => {
      if (!held.applying) pendingRules.remove([id]);
    },
    applying: held.applying,
    applyHeld: () => void applyHeld.apply(),
    reviewHeld,
    loading: dictionary ? rules.loading && !rules.data : flows.loading && !flows.data,
    error: dictionary ? (rules.error ?? config.error) : flows.error,
    retry: dictionary ? retry : flows.refetch,
    openSource: (query: string) => go('config', query),
    openEdit: (id: string) => {
      const rule = rules.data?.rules.find(rule => rule.rule_id === id);
      if (table.rows.some(row => row.id === id && row.modeManaged)) {
        go('activity', 'card=exit');
        return;
      }
      if (rule) editor.open({kind: 'edit', rule, outbound: rule.outbound ?? '', must: rule.must});
    },
    togglePause: (id: string) => {
      const held = paused.find(rule => rule.rule_id === id);
      const rule = held ?? rules.data?.rules.find(rule => rule.rule_id === id);
      if (rule)
        void editor.rewrite(rule, held ? resumeRule : pauseRule, held ? 'rule.resumed' : 'rule.paused', (source, rule) =>
          'anchor' in rule ? rule.anchor : ruleAnchor(source, rule, undefined, true)
        );
    }
  };
}
