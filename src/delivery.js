// These two public fields reuse the deployed escrow's delivery ABI. Never put a key in either.
export const deliveryFormat = 'milestone:mainnet:aes-gcm:v1';
export const deliveryNetwork = 'mainnet';
export const storageEpochs = 4;
export const fileLimit = 25 * 1024 * 1024;
export const ciphertextLimit = fileLimit + 2 + 1024 + 16; // length, filename and GCM tag
export const deliveryType = 'application/vnd.milestone.encrypted';

export function deliveryContext(chainId, contract, id, index, recipient) {
  return [chainId, contract.toLowerCase(), id, index, recipient.toLowerCase()].join(':');
}

export function saveFile(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}
const encoder = new TextEncoder();
const hex = bytes => Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
const bytes = value => Uint8Array.from(value.match(/../g), pair => parseInt(pair, 16));

export async function ciphertextDigest(cipher) {
  return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', cipher)));
}

export function recordNetwork(delivery, arcNetwork) {
  // Historical Seal records followed the Arc network. All new uploads use Mainnet.
  return !delivery || delivery.sealPrefix === deliveryFormat ? deliveryNetwork : arcNetwork;
}

export function newKey() {
  if (!globalThis.crypto?.subtle) throw new Error('Open Milestone over HTTPS to encrypt deliveries.');
  return 'ms1-' + hex(crypto.getRandomValues(new Uint8Array(32)));
}

async function importKey(code, usage) {
  if (!/^ms1-[0-9a-f]{64}$/.test(code)) throw new Error('Enter the full delivery key starting with ms1-.');
  return crypto.subtle.importKey('raw', bytes(code.slice(4)), 'AES-GCM', false, [usage]);
}

function params(iv, context) {
  return { name: 'AES-GCM', iv, additionalData: encoder.encode(deliveryFormat + ':' + context), tagLength: 128 };
}

export async function encryptDelivery(file, code, context) {
  if (!file?.size || file.size > fileLimit) throw new Error('Choose a file between 1 byte and 25 MB.');
  const name = encoder.encode(file.name);
  if (!name.length || name.length > 1024) throw new Error('Choose a shorter filename.');
  const key = await importKey(code, 'encrypt');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new Uint8Array(2 + name.length + file.size);
  new DataView(plain.buffer).setUint16(0, name.length);
  plain.set(name, 2);
  plain.set(new Uint8Array(await file.arrayBuffer()), 2 + name.length);
  const cipher = await crypto.subtle.encrypt(params(iv, context), key, plain);
  const sealNonce = '0x' + hex(iv);
  return {
    file: new File([cipher], 'milestone-' + hex(iv) + '.msenc', { type: deliveryType }),
    sealPrefix: deliveryFormat, sealNonce, digest: await ciphertextDigest(cipher),
  };
}

export async function decryptDelivery(cipher, code, context, delivery) {
  if (delivery.sealPrefix !== deliveryFormat || !/^0x[0-9a-f]{24}$/.test(delivery.sealNonce)) {
    throw new Error('Invalid delivery format.');
  }
  const key = await importKey(code.trim(), 'decrypt');
  let plain;
  try {
    plain = await crypto.subtle.decrypt(params(bytes(delivery.sealNonce.slice(2)), context), key, cipher);
  } catch {
    throw new Error('Could not authenticate the file. Check that the key matches this delivery version.');
  }
  const length = new DataView(plain).getUint16(0);
  if (!length || length > 1024 || length + 2 >= plain.byteLength) throw new Error('Invalid encrypted filename.');
  const name = new TextDecoder('utf-8', { fatal: true }).decode(plain.slice(2, 2 + length))
    .replace(/[\\/<>:"|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/g, '_').replace(/^\.+/, '_');
  return new File([plain.slice(2 + length)], name, { type: 'application/octet-stream' });
}
