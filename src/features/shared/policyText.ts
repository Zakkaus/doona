import {groupNameProblem, type GroupEntry} from '../../dae/groups';
import {enumLabel} from '../../i18n/enum';
import {isFragment} from '../../dae/text';
import type {Translator} from '../../i18n';
import {policyKindLabels} from '../../api/selectors';
import {groupGrammar, newGroupPolicies, policyKind} from '../../dae/vocab';
import type {Group} from '../../api/model';
import type {Engine} from '../../api/engines';

// A group without a policy line is a selector in honk, which is what `select` writes.
const IMPLIED = 'select';

// Translate native names without changing expressions saved by the editor.
export function policyLabel(value: string | null, t: Translator, engine: Engine['id'] = 'honk'): string {
  const native = value ?? (engine === 'dae' ? groupGrammar.dae.policies[0] : IMPLIED);
  const kind = policyKind(native, engine);
  return kind ? enumLabel(policyKindLabels, kind, t) : native;
}

export function groupPolicyText(policy: Pick<Group['policy'], 'kind' | 'native'>, t: Translator, engine: Engine['id'] = 'honk'): {label: string; id?: string} {
  const label = engine !== 'dae' && policy.native ? policyLabel(policy.native, t, engine) : enumLabel(policyKindLabels, policy.kind, t);
  const id = policy.native || policy.kind;
  return label === id ? {label} : {label, id};
}

// Whether a policy as written picks by hand. honk reads a policy it does not recognise as a selector too.
export const manualPolicy = (value: string | null, engine: Engine['id'] = 'honk'): boolean => (policyKind(value ?? '', engine) ?? 'selector') === 'selector';

// The picker keeps a policy it does not offer as its own choice, so opening an editor never rewrites it.
export function policyChoices(value: string | null, t: Translator) {
  const items: Array<{id: string; label: string; desc?: string}> = newGroupPolicies.map(item => ({
    id: item.id,
    label: t(item.label),
    desc: t(item.description)
  }));
  return {selected: value ?? IMPLIED, items: value && !items.some(item => item.id === value) ? [{id: value, label: policyLabel(value, t)}, ...items] : items};
}

const nameProblems = {invalid: 'group.badName', taken: 'group.takenName'} as const;
export function groupNameError(name: string, taken: ReadonlySet<string>, t: Translator, dae = false): string | null {
  if (!name.trim()) return t('nodes.nameMissing');
  // dae_config_lexer.go:81-82: ID starts with ASCII letter or underscore; config/patch.go:71-95 reserves must_.
  if (dae && (!/^[A-Za-z_]/.test(name) || name.startsWith('must_'))) return t('group.daeNameStart');
  const problem = groupNameProblem(name, taken);
  return problem ? t(nameProblems[problem]) : null;
}

// Values read from the file are written back as they were; only edited ones must fit on one line.
export function groupEditSafe(filters: string[], policy: string | null, entry: Pick<GroupEntry, 'filters' | 'policy'> | undefined): boolean {
  return filters.every(filter => entry?.filters.includes(filter) || isFragment(filter)) && (policy === (entry?.policy ?? null) || isFragment(policy ?? ''));
}
