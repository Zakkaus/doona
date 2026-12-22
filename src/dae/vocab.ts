import type {Group} from '../api/model';
import type {Engine} from '../api/engines';
import type {Key} from '../i18n';

// The dae configuration vocabulary the engine accepts, as honk's parser spells it (crates/honk-config/src/parser):
// the editor's completions and the demo validator both read from here so they cannot drift apart.
export const globalKeys = [
  'tproxy_port',
  'tproxy_port_protect',
  'pprof_port',
  'so_mark_from_dae',
  'log_level',
  'log_file',
  'disable_waiting_network',
  'lan_interface',
  'wan_interface',
  'auto_config_kernel_parameter',
  'data_dir',
  'store_subscribe',
  'tcp_check_url',
  'tcp_check_http_method',
  'udp_check_dns',
  'check_interval',
  'check_tolerance',
  'dial_mode',
  'nfqueue_enable',
  'allow_insecure',
  'sniffing_timeout',
  'tls_implementation',
  'utls_imitate',
  'tls_fragment',
  'tls_fragment_length',
  'tls_fragment_interval',
  'mptcp',
  'bootstrap_resolver',
  'fallback_resolver',
  'bandwidth_max_tx',
  'bandwidth_max_rx',
  'udp_warm_node_count',
  'preconnect_node_count',
  'max_concurrent_dials'
];
// Group policies: the canonical names first, then the dae spellings the engine maps onto them.
// Which contract kind a native policy expression behaves as, read as honk reads it: the name before `(`, trimmed, in
// ASCII lower case. Legacy min/random use its selector fallback; other unknown names stay undefined.
// honk rejects `honk` as the old name of `score`.
const honkPolicyKinds: Record<string, Group['policy']['kind']> = {
  select: 'selector',
  selector: 'selector',
  fixed: 'selector',
  min: 'selector',
  random: 'selector',
  urltest: 'urltest',
  min_moving_avg: 'urltest',
  min_avg10: 'urltest',
  min_last_delay: 'urltest',
  roundrobin: 'loadbalance',
  round_robin: 'loadbalance',
  loadbalance: 'loadbalance',
  balance: 'loadbalance',
  fallback: 'fallback',
  score: 'score'
};

// dae cmd/nativeapi_groups.go:125-136 classifies all other policies as urltest.
const daePolicyKinds: typeof honkPolicyKinds = {select: 'selector', fixed: 'fixed', random: 'random'};
export function policyKind(native: string, engine: Engine['id'] = 'honk'): Group['policy']['kind'] | undefined {
  const {strict, policyKinds, fallbackKind} = groupGrammar[engine];
  const args = native.indexOf('(');
  const name = (args === -1 ? native : native.slice(0, args)).trim();
  const base = strict ? name : name.replace(/[A-Z]/g, letter => letter.toLowerCase());
  return Object.hasOwn(policyKinds, base) ? policyKinds[base] : fallbackKind;
}
// Written out rather than read from policyKinds, so completion keeps to the spellings dae shares. dae's `random` is
// left out: honk reads it as an unknown policy and falls back to a selector.
export const policies = ['select', 'urltest', 'roundrobin', 'fallback', 'score', 'fixed', 'min_moving_avg', 'min_avg10', 'min_last_delay', 'loadbalance'];
// The policies a new group can start with, in the order the picker offers them.
export const newGroupPolicies: Array<{id: string; label: Key; description: Key}> = [
  {id: 'score', label: 'policy.kind.score', description: 'group.policy.scoreHint'},
  {id: 'min_moving_avg', label: 'policy.kind.urltest', description: 'group.policy.fastestHint'},
  {id: 'fallback', label: 'policy.kind.fallback', description: 'group.policy.fallbackHint'},
  {id: 'roundrobin', label: 'policy.kind.loadbalance', description: 'group.policy.spreadHint'},
  {id: 'select', label: 'policy.kind.selector', description: 'group.policy.manualHint'}
];
// dae common/consts/dialer.go:25-38 and component/outbound/dialer_selection_policy.go:31-82.
const daePolicies = ['min_moving_avg', 'min_avg10', 'min', 'random', 'fixed', 'select'];
// `strict` is dae's own group syntax: policy names in their exact case, an index as in `select(0)`, and no nested groups.
// `implied` is the policy of a group that writes none, a selector in honk, and `fallbackKind` the kind of a policy
// without one of its own.
const honkGroupGrammar = {
  strict: false,
  policies: newGroupPolicies.map(item => item.id),
  implied: 'select',
  policyKinds: honkPolicyKinds,
  fallbackKind: undefined
} as const;
export const groupGrammar = {
  dae: {strict: true, policies: daePolicies, implied: daePolicies[0], policyKinds: daePolicyKinds, fallbackKind: 'urltest'},
  honk: honkGroupGrammar,
  unknown: honkGroupGrammar
} as const;
// dae component/outbound/filter.go:245-319: name accepts exact, keyword and regexp2; subtag accepts exact and regexp2.
export const daeConditionKind = (kind: string) => kind !== 'group' && kind !== 'subtagKeyword';
export const indexedPolicy = (policy: string | null) => /^(fixed|select)\s*\(\s*([^()]*)\s*\)$/.exec(policy ?? '');
export function daePolicyValid(policy: string | null): boolean {
  const indexed = indexedPolicy(policy);
  if (indexed) return /^\d+$/.test(indexed[2].trim()) && Number.isSafeInteger(Number(indexed[2]));
  return policy !== null && policy !== 'fixed' && daePolicies.includes(policy);
}
// Built-in outbounds, as nodes, groups and rules name them; a rule may add `(must)`, which keeps DNS traffic from
// being hijacked for that rule.
export const builtinOutboundNames = ['direct', 'block'] as const;
type BuiltinOutbound = (typeof builtinOutboundNames)[number];
export const builtinOutbounds = [...builtinOutboundNames, ...builtinOutboundNames.map(name => `${name}(must)`)];
// A bare name only: where `(must)` can appear, in rule text, the callers strip or list it themselves.
export const isBuiltinOutbound = (name: string | null | undefined): name is BuiltinOutbound =>
  name != null && (builtinOutboundNames as readonly string[]).includes(name);
