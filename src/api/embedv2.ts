import type {components} from './types';
import type {HealthObservation, Node} from './model';

// Temporary: the embed-v2 fields that the #483 contract in types.ts does not carry yet. Delete this file once the
// contract update lands and the generated types carry them; until then a backend without a field reads as absent.

// A health row's last ten probes: how many answered, and the spread of those that did.
export type HealthStability = {window: 10; attempts: number; successes: number; jitter_ms: number | null};
// One successful latency sample, oldest first; the node detail's health rows carry up to ten.
export type LatencySample = {observed_at: string; latency_ms: number};
export type HealthV2 = HealthObservation & {stability?: HealthStability; history?: LatencySample[]};
export const stabilityOf = (health: HealthObservation | undefined) => (health as HealthV2 | undefined)?.stability;
export const historyOf = (health: HealthObservation | undefined) => (health as HealthV2 | undefined)?.history;
export const healthOf = (node: Node | undefined) => node?.health as HealthV2[] | undefined;

export type ExitIpVersion = 'auto' | 'ipv4' | 'ipv6' | 'both';
export type ExitIpRow = {ip: string | null; resolved_node_id: string | null; target: string; error: string | null};
export type ExitIpResult = {
  observed_at: string;
  target: components['schemas']['ProbeTarget'];
  ip_version: ExitIpVersion;
  ipv4: ExitIpRow | null;
  ipv6: ExitIpRow | null;
};
export type ExitIpRequest = {target: components['schemas']['ProbeTarget']; ip_version?: ExitIpVersion};
// honk lists the query among its resources as `exit_ip`.
export const exitIpOffered = (extension: unknown) => (extension as {exit_ip?: {available?: boolean}} | undefined)?.exit_ip?.available === true;

// A usage bucket's userspace connections opened in it.
export type UsageBucketV2 = {connections?: string};
