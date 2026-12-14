import {Button, Header, Menu, MenuItem, MenuSection, MenuTrigger, Text} from 'react-aria-components';
import {useT} from '../i18n';
import LinkOut from './icons/LinkOut';
import {Popover} from './Popover';
import './styles/ip-lookup.css';

// An address that opens its menu: `actions`, such as copying it, adding a rule for it or reading it again, then for a
// public address the lookup sites; nothing leaves the page until the viewer picks one.
export type IpAction = {id: string; label: string; onAction: () => void};
export function IpLookup({ip, address, sites = [], actions = []}: {ip: string; address: string; sites?: {name: string; href: string}[]; actions?: IpAction[]}) {
  const t = useT();
  const title = t('ip.lookupTitle', {ip});
  return (
    <MenuTrigger>
      <Button className="rp-link rp-ip-lookup" data-layout="inline">
        {address}
        {sites.length > 0 && <LinkOut />}
      </Button>
      <Popover className="rp-list-popover rp-ip-lookup-menu">
        <Menu onAction={key => actions.find(action => action.id === key)?.onAction()}>
          {actions.length > 0 && (
            <MenuSection>
              {actions.map(action => (
                <MenuItem key={action.id} id={action.id} className="rp-item plain" textValue={action.label}>
                  <span className="rp-item-text">
                    <Text slot="label">{action.label}</Text>
                  </span>
                </MenuItem>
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
                <MenuItem key={site.name} id={site.name} href={site.href} target="_blank" rel="noreferrer" className="rp-item plain" textValue={site.name}>
                  <span className="rp-item-text">
                    <Text slot="label">{site.name}</Text>
                  </span>
                  <LinkOut />
                </MenuItem>
              ))}
            </MenuSection>
          )}
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
