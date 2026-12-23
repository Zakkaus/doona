import type {Group} from '../src/api/model';

// A group's settings where its configuration names none; each call returns a new object for the caller to fill in.
// A group that tests its members also goes idle, so the idle timeout has a value to show and edit. As in honk, a
// group has a default member only where its `default` names one.
export function groupConfig(kind: Group['policy']['kind']): Group['config'] {
  return {
    // The caller lists the members once it has them.
    member_ids: [],
    default_member_id: null,
    final_outbound: null,
    exit: null,
    check_url: null,
    check_interval: 30,
    tolerance: 10,
    idle_timeout: kind === 'selector' ? null : 1800,
    interrupt_connections: false,
    tcp_udp_affinity: null
  };
}
export function groupCapabilities(kind: Group['policy']['kind']): Group['capabilities'] {
  return {
    can_select: kind === 'selector',
    can_override: kind !== 'selector',
    supports_nested_groups: true,
    mutable_config: [
      'name',
      'policy',
      'default_member_id',
      'final_outbound',
      ...(kind === 'selector' ? [] : (['check_url', 'idle_timeout'] as const)),
      'tolerance',
      'interrupt_connections'
    ],
    probe_transports: ['tcp', 'udp']
  };
}
