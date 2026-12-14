import {sourceIp} from '../../api/selectors';
import {useT} from '../../i18n';
import {IpLookup, type IpAction} from '../../ui/IpLookup';
import {copyAddressAction, ipLookupSites} from './ipLookup';

// An address in a list as linked text that opens its menu: copy it, then `actions`, then the lookup sites when it is a
// public IP, with or without its port. A missing address stays a dash.
export function AddressMenu({address, actions = [], code}: {address: string; actions?: IpAction[]; code?: boolean}) {
  const t = useT();
  if (address === '—') return address;
  const ip = sourceIp(address);
  return (
    <IpLookup ip={ip ?? address} address={address} sites={ip ? ipLookupSites(ip) : []} actions={[copyAddressAction(address, t), ...actions]} code={code} />
  );
}
