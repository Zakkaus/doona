import {useState} from 'react';
import {advancedFields, manualFields, manualInvalid, type ManualField, protocolName, protocols, type NodeFields} from '../../dae/nodeForm';
import {parseWireguardConf, pasteWireguardConf, type WireguardRefusal} from '../../dae/wireguardConf';
import {useT, type Key} from '../../i18n';
import {TextArea} from '../../ui/TextArea';
import {Checkbox, Disclosure, Field, InlineAlert, LabeledSelect, NumberField, numberFromText, TextField, textFromNumber, Toolbar} from '../../ui/ui';

const labels: Record<string, Key> = {
  username: 'login.username',
  uuid: 'nodes.manual.uuid',
  flow: 'nodes.manual.flow',
  password: 'login.password',
  method: 'nodes.manual.method',
  security: 'nodes.manual.security',
  sni: 'nodes.manual.sni',
  insecure: 'nodes.manual.insecure',
  pbk: 'nodes.manual.publicKey',
  sid: 'nodes.manual.shortId',
  type: 'nodes.manual.transport',
  transportHost: 'nodes.xhttp.host',
  path: 'nodes.xhttp.path',
  mode: 'nodes.xhttp.mode',
  serviceName: 'nodes.manual.service',
  obfs: 'nodes.manual.obfs',
  'obfs-password': 'nodes.manual.obfsPassword',
  congestion_control: 'nodes.manual.congestion',
  tcp_congestion_control: 'nodes.manual.congestion',
  publickey: 'nodes.manual.publicKey',
  presharedkey: 'nodes.manual.presharedKey',
  address: 'nodes.manual.tunnelAddress'
};
// Protocol terms and option names that honk's links spell out stay as they are: a field without a label here is named by its key.
const terms: Record<string, string> = {
  alpn: 'ALPN',
  spx: 'SpiderX',
  ech_config: 'ECH config',
  allowedips: 'AllowedIPs',
  keepalive: 'PersistentKeepalive',
  reserved: 'Reserved'
};
const refusals: Record<WireguardRefusal, Key> = {
  notWireguard: 'nodes.manual.wireguardNotConfig',
  severalPeers: 'nodes.preview.skip.unsupportedWireguardPeers',
  amnezia: 'nodes.manual.wireguardAmnezia'
};

// Fills the fields from a pasted configuration. The text holds a private key, so it lives only in this component's state.
function WireguardConf({isDisabled, onChange}: {isDisabled?: boolean; onChange: (key: string, value: string) => void}) {
  const t = useT();
  const [text, setText] = useState('');
  const read = text.trim() ? parseWireguardConf(text) : null;
  return (
    <TextArea
      label={t('nodes.manual.wireguardConfig')}
      description={t('nodes.manual.wireguardConfigHelp')}
      value={text}
      spellCheck="false"
      isDisabled={isDisabled}
      error={read && 'refusal' in read ? t(refusals[read.refusal]) : undefined}
      onChange={value => {
        setText(value);
        for (const [key, field] of Object.entries(pasteWireguardConf(text, value))) onChange(key, field);
      }}
    />
  );
}

// The manual tab of the add dialog: the fields manualFields lists for the chosen protocol, and the link they make.
export function ManualFields({
  draft,
  schemes,
  link,
  nameError,
  linkError,
  linkRefused,
  isDisabled,
  onChange
}: {
  draft: NodeFields;
  // The link schemes the backend reads, or null where that is not known.
  schemes: readonly string[] | null;
  link: string;
  nameError?: string;
  linkError?: string;
  // The backend refused the link on submit, so its error is brought into view.
  linkRefused?: boolean;
  isDisabled?: boolean;
  onChange: (key: string, value: string) => void;
}) {
  const t = useT();
  const invalid = manualInvalid(draft);
  const choice = (id: string) => ({id, label: id === '' ? t('ui.none') : id});
  const advanced = advancedFields(draft);
  const field = ({key, options, flag, required, range}: ManualField) => {
    const uuid = key === 'username' && draft.protocol !== 'socks5';
    const wireguard = draft.protocol === 'wireguard';
    const message = wireguard && key === 'password' ? 'nodes.manual.privateKey' : labels[uuid ? 'uuid' : key];
    const label = message ? t(message) : wireguard && key === 'mtu' ? 'MTU' : (terms[key] ?? key);
    return options ? (
      <LabeledSelect
        key={key}
        label={label}
        items={options.map(choice)}
        value={draft[key] ?? options[0]}
        isDisabled={isDisabled}
        onChange={value => onChange(key, value)}
      />
    ) : flag ? (
      <Checkbox key={key} label={label} isSelected={!!draft[key]} isDisabled={isDisabled} onChange={on => onChange(key, on ? flag : '')} />
    ) : range ? (
      <NumberField
        key={key}
        isRequired={required}
        isDisabled={isDisabled}
        label={label}
        value={numberFromText(draft[key] ?? '')}
        minValue={range[0]}
        maxValue={range[1]}
        step={1}
        error={draft[key] && invalid.includes(key) ? t('nodes.manual.valueInvalid') : undefined}
        onChange={value => onChange(key, textFromNumber(value))}
      />
    ) : (
      <TextField
        key={key}
        isRequired={required}
        isDisabled={isDisabled}
        label={label}
        value={draft[key] ?? ''}
        spellCheck={false}
        error={draft[key] && invalid.includes(key) ? t(uuid ? 'nodes.manual.uuidInvalid' : 'nodes.manual.valueInvalid') : undefined}
        onChange={value => onChange(key, value)}
      />
    );
  };
  return (
    <>
      <LabeledSelect
        label={t('ui.protocol')}
        items={protocols.filter(id => !schemes || schemes.includes(id)).map(id => ({id, label: protocolName(id)}))}
        value={draft.protocol}
        isDisabled={isDisabled}
        onChange={value => onChange('protocol', value)}
      />
      {draft.protocol === 'wireguard' && <WireguardConf isDisabled={isDisabled} onChange={onChange} />}
      <TextField isRequired isDisabled={isDisabled} label={t('ui.name')} value={draft.name} error={nameError} onChange={value => onChange('name', value)} />
      <Toolbar className="top">
        <TextField
          isRequired
          isDisabled={isDisabled}
          label={t('nodes.manual.host')}
          value={draft.host}
          spellCheck={false}
          error={draft.host && invalid.includes('host') ? t('nodes.manual.hostInvalid') : undefined}
          onChange={value => onChange('host', value)}
        />
        <NumberField
          isRequired
          isDisabled={isDisabled}
          label={t('nodes.manual.port')}
          width={120}
          value={numberFromText(draft.port)}
          minValue={1}
          maxValue={65535}
          step={1}
          error={invalid.includes('port') ? t('nodes.manual.portInvalid') : undefined}
          onChange={value => onChange('port', textFromNumber(value))}
        />
      </Toolbar>
      {manualFields(draft).map(field)}
      {advanced.length > 0 && (
        <Disclosure title={t('nodes.manual.advanced')}>
          <div className="rp-list">{advanced.map(field)}</div>
        </Disclosure>
      )}
      {link && (
        <Field label={t('nodes.manual.generated')}>
          <span className="rp-code rp-node-link">{link}</span>
        </Field>
      )}
      {linkError && <InlineAlert takeFocus={linkRefused}>{linkError}</InlineAlert>}
    </>
  );
}
