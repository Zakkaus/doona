export type WireguardRefusal = 'notWireguard' | 'severalPeers' | 'amnezia';
// The settings AmneziaWG adds, which honk refuses.
const amneziaKeys = ['jc', 'jmin', 'jmax', 's1', 's2', 's3', 's4', 'h1', 'h2', 'h3', 'h4', 'i1', 'i2', 'i3', 'i4', 'i5', 'headerprotectionkey'];
// The node form's fields as a wg-quick configuration sets them. What it leaves out is emptied, so a second paste keeps nothing
// of the first. It holds a private key: never log or store the text.
export function parseWireguardConf(text: string): {fields: Record<string, string>} | {refusal: WireguardRefusal} {
  // Values by `section.key`, lowercased; a repeated key keeps every value.
  const values = new Map<string, string[]>();
  let section = '';
  let peers = 0;
  let amnezia = false;
  for (const raw of text.split('\n')) {
    const line = raw.replace(/[#;].*/, '').trim();
    const header = line.match(/^\[(.*)\]$/);
    if (header) {
      section = header[1].trim().toLowerCase();
      if (section === 'peer') peers++;
      continue;
    }
    const equals = line.indexOf('=');
    if (equals < 0) continue;
    const key = line.slice(0, equals).trim().toLowerCase();
    amnezia ||= amneziaKeys.includes(key);
    const name = `${section}.${key}`;
    values.set(name, [...(values.get(name) ?? []), line.slice(equals + 1).trim()]);
  }
  const last = (name: string) => values.get(name)?.at(-1);
  const list = (name: string) =>
    values
      .get(name)
      ?.flatMap(value => value.split(','))
      .map(value => value.trim())
      .filter(Boolean)
      .join(',');
  const privateKey = last('interface.privatekey');
  const publicKey = last('peer.publickey');
  if (!privateKey || !publicKey) return {refusal: 'notWireguard'};
  if (peers > 1) return {refusal: 'severalPeers'};
  if (amnezia) return {refusal: 'amnezia'};
  const endpoint = last('peer.endpoint')?.match(/^(?:\[([^\]]+)\]|([^:]+)):(\d+)$/);
  const keepalive = last('peer.persistentkeepalive');
  const fields = {
    password: privateKey,
    address: list('interface.address') ?? '',
    mtu: last('interface.mtu') ?? '',
    publickey: publicKey,
    presharedkey: last('peer.presharedkey') ?? '',
    allowedips: list('peer.allowedips') ?? '',
    reserved: list('peer.reserved') ?? '',
    keepalive: !keepalive || keepalive.toLowerCase() === 'off' ? '' : keepalive,
    host: endpoint?.[1] ?? endpoint?.[2] ?? '',
    port: endpoint?.[3] ?? '51820'
  };
  return {fields};
}
// What the box's new text changes in the form. A refused text takes back the keys an accepted one filled in, so the form cannot
// add the earlier configuration under the error; emptying the box keeps the fields.
export function pasteWireguardConf(previous: string, text: string): Record<string, string> {
  const read = parseWireguardConf(text);
  if ('fields' in read) return read.fields;
  return text.trim() && 'fields' in parseWireguardConf(previous) ? {password: '', publickey: '', presharedkey: ''} : {};
}
