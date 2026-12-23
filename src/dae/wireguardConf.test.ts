import {describe, expect, it} from 'vitest';
import {parseWireguardConf, pasteWireguardConf} from './wireguardConf';

const key = (letter: string) => `${letter.repeat(42)}A=`;
const conf = `
# comment
[interface]
PrivateKey = ${key('a')}
address = 172.16.0.2/32
Address = fd00::2/128
DNS = 1.1.1.1
MTU = 1280

[Peer]
PublicKey=${key('b')} ; comment
PresharedKey = ${key('c')}
AllowedIPs = 0.0.0.0/0, ::/0
Endpoint = [2001:db8::1]:51820
PersistentKeepalive = off
Reserved = 1, 2, 3
`;

describe('parseWireguardConf', () => {
  it('reads the fields of a whole file', () => {
    expect(parseWireguardConf(conf)).toEqual({
      fields: {
        password: key('a'),
        address: '172.16.0.2/32,fd00::2/128',
        mtu: '1280',
        publickey: key('b'),
        presharedkey: key('c'),
        allowedips: '0.0.0.0/0,::/0',
        reserved: '1,2,3',
        keepalive: '',
        host: '2001:db8::1',
        port: '51820'
      }
    });
  });

  it('empties what a file leaves out', () => {
    expect(parseWireguardConf(`[Interface]\nPrivateKey = ${key('a')}\n[Peer]\nPublicKey = ${key('b')}`)).toEqual({
      fields: {
        password: key('a'),
        address: '',
        mtu: '',
        publickey: key('b'),
        presharedkey: '',
        allowedips: '',
        reserved: '',
        keepalive: '',
        host: '',
        port: '51820'
      }
    });
  });

  it('takes back the keys of an accepted paste when the next text is refused', () => {
    expect(pasteWireguardConf(conf, 'text')).toEqual({password: '', publickey: '', presharedkey: ''});
    expect(pasteWireguardConf(conf, '')).toEqual({});
    expect(pasteWireguardConf('', 'text')).toEqual({});
  });

  it('refuses several peers, AmneziaWG and other text', () => {
    expect(parseWireguardConf(`${conf}[Peer]\nPublicKey = ${key('d')}`)).toEqual({refusal: 'severalPeers'});
    expect(parseWireguardConf(conf.replace('MTU = 1280', 'Jc = 4'))).toEqual({refusal: 'amnezia'});
    expect(parseWireguardConf('vless://example.com:443')).toEqual({refusal: 'notWireguard'});
  });
});
