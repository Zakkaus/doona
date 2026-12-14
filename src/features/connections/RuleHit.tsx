import {useT} from '../../i18n';
import {Button, Kv, Link, LinkButton, PopoverDialog} from '../../ui/ui';
import InfoCircle from '../../ui/icons/InfoCircle';
import type {QuickRuleSeed} from '../shared/useQuickRule';
import type {ConnectionRowRule} from './useConnectionRule';
import type {ConnectionRowView} from './tableRows';

// The rule column of a connection: the matched rule opens a note on why the connection took its route, the rule, the
// groups it passed and the outbound that carried it, with the actions the page already has for a rule: show it, add one.
export function RuleHit({row, action}: {row: Pick<ConnectionRowView, 'rule' | 'path' | 'node' | 'target' | 'seed'>; action: ConnectionRowRule}) {
  const t = useT();
  const {expression, href} = row.rule;
  if (!expression) return <>—</>;
  const seed: QuickRuleSeed = row.seed;
  return (
    <PopoverDialog
      title={t('conn.ruleHit')}
      trigger={
        <LinkButton className="rp-rule-hit">
          <span className="text">{expression}</span>
          <InfoCircle />
        </LinkButton>
      }
    >
      {close => (
        <>
          <Kv row items={[[t('ui.rule'), expression], ...(row.path ? [[t('conn.chain'), row.path] as [string, string]] : []), [t('ui.outbound'), row.node]]} />
          <div className="rp-rule-hit-actions">
            <Button
              quiet
              isDisabled={!action.canAdd(seed)}
              onPress={() => {
                close();
                action.open(seed);
              }}
            >
              {t('rule.add')}
            </Button>
            {href && (
              <Link appearance="button" href={href} onPress={close}>
                {t('conn.showRule')}
              </Link>
            )}
          </div>
        </>
      )}
    </PopoverDialog>
  );
}
