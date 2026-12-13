import {Button, Header, Menu, MenuItem, MenuSection, MenuTrigger, Popover, Text} from 'react-aria-components';
import {useT} from '../i18n';
import LinkOut from './icons/LinkOut';
import {usePopoverBoundary} from './hooks';
import './styles/ip-lookup.css';

// A public address that opens a menu of lookup sites; nothing leaves the page until the viewer picks one. `actions`,
// such as copying the address or reading it again, come first in their own section.
export type IpAction = {id: string; label: string; onAction: () => void};
export function IpLookup({ip, address, sites, actions = []}: {ip: string; address: string; sites: {name: string; href: string}[]; actions?: IpAction[]}) {
  const t = useT();
  const title = t('ip.lookupTitle', {ip});
  const boundary = usePopoverBoundary();
  return (
    <MenuTrigger>
      <Button className="rp-link rp-ip-lookup" data-layout="inline">
        {address}
        <LinkOut />
      </Button>
      <Popover className="rp-popover rp-list-popover rp-ip-lookup-menu" placement="bottom start" boundaryElement={boundary}>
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
        </Menu>
      </Popover>
    </MenuTrigger>
  );
}
