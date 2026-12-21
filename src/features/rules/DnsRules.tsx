import type {ReactNode} from 'react';
import {useT} from '../../i18n';
import {Card, Link} from '../../ui/ui';
import type {PageProps} from '../../shell/routes';
import type {DnsPipelineList} from '../../dae/ruleText';
import {RuleDictionary} from './RuleList';
import {useDnsPipelineList, useDnsRuleLinks, useDnsRuleList, useDnsRuleLists} from './useDnsRuleList';

// The DNS tab: request rules pick how a query is resolved, response rules what happens to the answer. A flat `routing`
// configuration lists its pipeline instead.
export function DnsRules(props: PageProps) {
  const t = useT();
  const request = useDnsRuleList(props, 'request');
  const response = useDnsRuleList(props, 'response');
  const lists = useDnsRuleLists();
  const links = useDnsRuleLinks();
  // The links head whichever list comes first.
  const aside = (links.logHref || links.configHref) && (
    <span className="rp-cluster">
      {links.logHref && (
        <Link appearance="link" href={links.logHref}>
          {t('dns.log')}
        </Link>
      )}
      {links.configHref && (
        <Link appearance="link" href={links.configHref}>
          {t('dns.openConfig')}
        </Link>
      )}
    </span>
  );
  return (
    <div className="rp-col">
      {lists.request && (
        <Card title={request.copy.label} note={t('rule.dns.requestNote')} aside={aside}>
          <RuleDictionary view={request} />
        </Card>
      )}
      {lists.response && (
        <Card title={response.copy.label} note={t('rule.dns.responseNote')}>
          <RuleDictionary view={response} />
        </Card>
      )}
      {lists.pipelines.map((list, i) => (
        <PipelineCard key={list.id} {...props} list={list} aside={!lists.request && !lists.response && i === 0 ? aside : undefined} />
      ))}
    </div>
  );
}

function PipelineCard({list, aside, ...props}: PageProps & {list: DnsPipelineList; aside: ReactNode}) {
  const t = useT();
  const view = useDnsPipelineList(props, list);
  return (
    <Card title={view.copy.label} note={t(list.noteKey)} aside={aside}>
      <RuleDictionary view={view} />
    </Card>
  );
}
