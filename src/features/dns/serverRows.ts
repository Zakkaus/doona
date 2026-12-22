import type {ConfigSource} from '../../api/model';
import {dnsServerUses, isDnsServerName, isDnsServerUrl, readDnsServers, sameDnsServer, writesRequestFallback, type DnsServer} from '../../dae/dnsServers';
import {dnsPipelineNames} from '../../dae/ruleText';
import {fileName} from '../../dae/sources';
import {refusalMessage} from '../../i18n/backend';
import type {Translator} from '../../i18n';
import {within} from '../../shell/route';

export type DnsServerRow = {
  id: string;
  name: string;
  // The address as the configuration writes it, with the outbound it dials through.
  address: string;
  where: string;
  sourceQuery: string;
  // Why the entry cannot be changed here, or null when it can.
  reason: string | null;
  source: ConfigSource;
  server: DnsServer;
};

export const readOnlyReason = (source: ConfigSource | undefined, t: Translator) =>
  refusalMessage({reason: source?.read_only_reason}, t) ?? t('config.readOnlyAttempt');

// `blocked` is why nothing can be changed at all, which every row then gives.
export function dnsServerRows(sources: ConfigSource[], blocked: string | null, t: Translator): DnsServerRow[] {
  const listed = sources.flatMap(source => readDnsServers(source.content).map(server => ({source, server})));
  return listed.map(({source, server}) => {
    const line = server.line + 1;
    return {
      // Two blocks may share a line, so the position in the source tells the rows apart.
      id: `${source.id}:${server.entry.from}`,
      name: server.name,
      address: server.outbound === null ? server.address : `${server.address} -> ${server.outbound}`,
      where: `${fileName(source)}:${line}`,
      sourceQuery: within('', {tab: 'source', source: source.id, line: String(line)}),
      reason:
        blocked ??
        (!source.writable
          ? readOnlyReason(source, t)
          : listed.filter(other => sameDnsServer(other.server.name, server.name)).length > 1
            ? t('dns.server.duplicate')
            : server.editable
              ? null
              : t('dns.server.notLocated')),
      source,
      server
    };
  });
}

export type DnsServerUse = {id: string; where: string; statement: string};
export const dnsServerUsedBy = (sources: ConfigSource[], name: string): DnsServerUse[] =>
  sources.flatMap(source =>
    dnsServerUses(source.content, name).map(({line, statement}) => ({id: `${source.id}:${line}`, where: `${fileName(source)}:${line + 1}`, statement}))
  );

// Why the server cannot be renamed or removed, or null when nothing uses it.
export const dnsServerRefusal = (sources: ConfigSource[], name: string, uses: DnsServerUse[], t: Translator) =>
  sameDnsServer(name, 'default') && !sources.some(source => writesRequestFallback(source.content))
    ? t('dns.server.defaultInUse')
    : uses.length
      ? t('dns.server.inUse', {name})
      : null;

// The first server has to be `default` while no request fallback is written: declaring any ends honk's built-in one.
export const needsDefaultServer = (sources: ConfigSource[]) =>
  !sources.some(source => readDnsServers(source.content).length || writesRequestFallback(source.content));

export type DnsServerForm = {name: string; address: string};
// What keeps the form from being saved, by field; `reason` is the first of them, for the disabled button. A name or an
// address left as written is not checked again.
export function dnsServerProblems(form: DnsServerForm, edited: DnsServer | null, sources: ConfigSource[], t: Translator) {
  const name = form.name.trim();
  const address = form.address.trim();
  const taken = () =>
    [...sources.flatMap(source => [...dnsPipelineNames(source.content), ...readDnsServers(source.content).map(server => server.name)])].some(
      other => sameDnsServer(other, name) && !(edited && sameDnsServer(other, edited.name))
    );
  const nameError =
    !name || name === edited?.name
      ? undefined
      : !isDnsServerName(name)
        ? t('dns.server.nameInvalid')
        : taken()
          ? t('dns.server.nameTaken')
          : !edited && needsDefaultServer(sources) && !sameDnsServer(name, 'default')
            ? t('dns.server.nameDefault')
            : undefined;
  // honk reads a scheme in capitals, or one without its slashes, as part of a UDP address.
  const written = /^[a-z\d+]+:\/\//.test(address) && isDnsServerUrl(address);
  const addressError = !address || address === edited?.address || written ? undefined : t('dns.server.addressInvalid');
  return {
    name: nameError,
    address: addressError,
    reason: (!name ? t('nodes.nameMissing') : nameError) ?? (!address ? t('dns.server.addressInvalid') : addressError) ?? null
  };
}

const presets = {alidns: 'https://dns.alidns.com/dns-query', dnspod: 'https://doh.pub/dns-query', cloudflare: 'https://cloudflare-dns.com/dns-query'};
export const dnsServerPresets = (t: Translator) => [
  {id: 'custom', label: t('settings.geodataCustom')},
  {id: 'alidns', label: 'AliDNS'},
  {id: 'dnspod', label: 'DNSPod'},
  {id: 'cloudflare', label: 'Cloudflare'}
];
// The form a provider fills in, under the first free name, or `default` where the first server has to be that.
export function dnsPresetForm(id: string, taken: string[], needsDefault: boolean): DnsServerForm {
  if (!(id in presets)) return {name: '', address: ''};
  let name = needsDefault ? 'default' : id;
  for (let i = 2; taken.some(other => sameDnsServer(other, name)); i++) name = `${id}${i}`;
  return {name, address: presets[id as keyof typeof presets]};
}
