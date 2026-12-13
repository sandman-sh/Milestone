import { bytesToHex, hexToBytes, keccak256, stringToHex, verifyMessage } from 'viem';

const utf8 = new TextEncoder();
const lifetime = 4 * 60 * 60 * 1000;
const curve = { name: 'ECDH', namedCurve: 'P-256' };
const randomHex = size => bytesToHex(crypto.getRandomValues(new Uint8Array(size)));

export function projectRoom({ origin, chainId, contract, id, client, freelancer, account }) {
  const members = [client.toLowerCase(), freelancer.toLowerCase()];
  const role = members.indexOf(account.toLowerCase());
  if (role < 0 || members[0] === members[1]) throw new Error('This wallet is not a project participant.');
  const scope = [
    'Milestone private chat v1', origin, 'Arc chain ' + chainId, 'Escrow ' + contract.toLowerCase(),
    'Project ' + id, 'Client ' + members[0], 'Freelancer ' + members[1],
  ].join('\n');
  return { scope, role, me: members[role], other: members[1 - role], id: keccak256(stringToHex(scope)).slice(2) };
}

function challenge(room, address, { pub, expires }) {
  return [room.scope, 'Sign in as ' + address, 'Expires ' + new Date(expires).toISOString(),
    'Chat public key ' + pub, 'This signature authorizes chat only. No transfer or gas fee.'].join('\n');
}

export async function signSession(room, sign) {
  if (!globalThis.crypto?.subtle) throw new Error('Open Milestone over HTTPS to use private chat.');
  const { privateKey, publicKey } = await crypto.subtle.generateKey(curve, false, ['deriveBits']);
  const pub = bytesToHex(new Uint8Array(await crypto.subtle.exportKey('raw', publicKey)));
  const expires = Date.now() + lifetime;
  const message = challenge(room, room.me, { pub, expires });
  const signature = await sign(message);
  if (!await verifyMessage({ address: room.me, message, signature })) throw new Error('Sign with your connected Arc wallet.');
  return { privateKey, room, pub, expires, signature };
}

export function hello({ pub, expires, signature }) {
  return { pub, expires, signature, nonce: randomHex(32) };
}

// Each reconnect uses a fresh pair of challenges. Exchanging encrypted ready
// packets proves possession of both signed keys before allowing chat data.
export async function secureChannel(session, local, remote) {
  const { room, privateKey } = session;
  const now = Date.now();
  if (!remote || !/^0x04[0-9a-f]{128}$/.test(remote.pub) || !/^0x[0-9a-f]{64}$/.test(remote.nonce) ||
      !/^0x[0-9a-fA-F]{130}$/.test(remote.signature) || !Number.isSafeInteger(remote.expires) ||
      remote.expires <= now || session.expires <= now || remote.expires > now + lifetime + 60000 ||
      !await verifyMessage({ address: room.other, message: challenge(room, room.other, remote), signature: remote.signature })) {
    throw new Error('Could not verify the other wallet.');
  }
  const publicKey = await crypto.subtle.importKey('raw', hexToBytes(remote.pub), curve, false, []);
  const secret = await crypto.subtle.deriveBits({ name: 'ECDH', public: publicKey }, privateKey, 256);
  const master = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  const pair = room.role === 0 ? [local, remote] : [remote, local];
  const salt = utf8.encode(pair.map(p => p.pub + p.nonce).join('|'));
  const key = role => crypto.subtle.deriveKey({
    name: 'HKDF', hash: 'SHA-256', salt, info: utf8.encode(room.scope + '\nfrom ' + role),
  }, master, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
  const [outbound, inbound] = await Promise.all([key(room.role), key(1 - room.role)]);
  const expires = Math.min(local.expires, remote.expires);
  let sent = 0, received = 0;
  function params(sequence) {
    if (Date.now() >= expires || sequence > 0xffffffff) throw new Error('Chat session expired.');
    const iv = new Uint8Array(12);
    new DataView(iv.buffer).setUint32(8, sequence);
    return { name: 'AES-GCM', iv };
  }
  return {
    expires,
    async seal(payload) {
      const encrypted = await crypto.subtle.encrypt(params(sent++), outbound, utf8.encode(JSON.stringify(payload)));
      return bytesToHex(new Uint8Array(encrypted));
    },
    async open(data) {
      if (typeof data !== 'string' || data.length > 28000 || !/^0x[0-9a-f]+$/.test(data)) throw new Error('Invalid chat packet.');
      const bytes = await crypto.subtle.decrypt(params(received), inbound, hexToBytes(data));
      received++;
      return JSON.parse(new TextDecoder().decode(bytes));
    },
  };
}
