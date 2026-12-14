import {Header, Menu, MenuSection, MenuTrigger} from 'react-aria-components';
import {useT} from '../i18n';
import LinkOut from './icons/LinkOut';
import {LinkButton} from './LinkButton';
import {PlainItem} from './Menu';
import {Popover} from './Popover';
import {TextTooltip} from './Tooltip';
import './styles/ip-lookup.css';

// An address that opens its menu: `actions`, such as copying it, adding a rule for it or reading it again, then for a
// public address the lookup sites; nothing leaves the page until the viewer picks one. A cut address shows whole in its
// tip; `code` sets it in the code face, as in a list of addresses.
export type IpAction = {id: string; label: string; onAction: () => void};
export function IpLookup({
  ip,
  address,
  sites = [],
  actions = [],
  code
}: {
  ip: string;
  address: string;
  sites?: {name: string; href: string}[];
  actions?: IpAction[];
  code?: boolean;
}) {
  const t = useT();
  const title = t('ip.lookupTitle', {ip});
  return (
    <MenuTrigger>
      <LinkButton className={code ? 'rp-code' : undefined}>
        <TextTooltip>{address}</TextTooltip>
        {sites.length > 0 && <LinkOut />}
      </LinkButton>
      <Popover className="rp-list-popover">
        <Menu onAction={key => actions.find(action => action.id === key)?.onAction()}>
          {actions.length > 0 && (
            <MenuSection>
              {actions.map(action => (
                <PlainItem key={action.id} id={action.id} label={action.label} />
              ))}
            </MenuSection>
          )}
          {sites.length > 0 && (
            <MenuSection>
              <Header className="rp-sec-h rp-ip-lookup-head">
                {title}
                <span className="desc">{t('ip.lookupNote')}</span>
              </Header>
              {sites.map(site => (
                <PlainItem key={site.name} id={site.name} label={site.name} href={site.href} />
              ))}
            </MenuSection>
          )}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
