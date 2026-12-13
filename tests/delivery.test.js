import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ciphertextDigest, deliveryFormat, deliveryNetwork, deliveryType, decryptDelivery, encryptDelivery, fileLimit, newKey, recordNetwork } from '../src/delivery.js';
import { networks } from '../src/networks.js';
import { morseConfig } from '@arcadiasystems/morse-sdk';

const context = '5042002:escrow:3:0:recipient';
const original = new File(['Private release package', new Uint8Array([0, 1, 255])], 'design 💜.zip');

test('Morse and Walrus use Mainnet for new deliveries on both Arc networks', () => {
  assert.equal(deliveryNetwork, 'mainnet');
  assert.equal(morseConfig({ network: deliveryNetwork }).network, 'mainnet');
  assert.equal(networks[deliveryNetwork].walrusRelay, 'https://upload-relay.mainnet.walrus.space');
  for (const arc of ['testnet', 'mainnet']) {
    assert.equal(recordNetwork(undefined, arc), 'mainnet');
    assert.equal(recordNetwork({ sealPrefix: deliveryFormat }, arc), 'mainnet');
    assert.equal(recordNetwork({ sealPrefix: '0x1234' }, arc), arc);
  }
});

test('only encrypted bytes and anonymous metadata go to Morse, with a fresh nonce per attempt', async () => {
  const key = newKey();
  const { file, ...metadata } = await encryptDelivery(original, key, context);
  const retry = await encryptDelivery(original, key, context);
  assert.notEqual(metadata.sealNonce, retry.sealNonce);
  assert.match(metadata.sealNonce, /^0x[a-f0-9]{24}$/);
  assert.equal(file.type, deliveryType);
  assert.equal(file.name, 'milestone-' + metadata.sealNonce.slice(2) + '.msenc');
  assert.ok(!JSON.stringify(metadata).includes(key.slice(4)));
  assert.ok(!(await file.text()).includes('Private release package'));
  const result = await decryptDelivery(await file.arrayBuffer(), key + '\n', context, metadata);
  assert.equal(result.name, original.name);
  assert.deepEqual(await result.arrayBuffer(), await original.arrayBuffer());
});

test('rejects incorrect keys, mutated bytes, wrong milestone, or unsupported public metadata', async () => {
  const key = newKey();
  const { file, ...metadata } = await encryptDelivery(original, key, context);
  const bytes = new Uint8Array(await file.arrayBuffer());
  assert.equal(await ciphertextDigest(bytes), metadata.digest);
  await assert.rejects(decryptDelivery(bytes, newKey(), context, metadata), /authenticate/);
  await assert.rejects(decryptDelivery(bytes, 'invalid', context, metadata), /delivery key/);
  await assert.rejects(decryptDelivery(bytes, key, context + '2', metadata), /authenticate/);
  await assert.rejects(decryptDelivery(bytes, key, context, { ...metadata, sealNonce: '0x55' }), /format/);
  bytes[1] ^= 1;
  assert.notEqual(await ciphertextDigest(bytes), metadata.digest);
  await assert.rejects(decryptDelivery(bytes, key, context, metadata), /authenticate/);
});

test('rejects empty and oversized files, preserves the maximum accepted file', async () => {
  const key = newKey();
  await assert.rejects(encryptDelivery(new File([], 'empty'), key, context), /25 MB/);
  await assert.rejects(encryptDelivery({ size: fileLimit + 1 }, key, context), /25 MB/);
  const input = new File([new Uint8Array(fileLimit)], 'large.zip');
  const { file, ...metadata } = await encryptDelivery(input, key, context);
  const output = await decryptDelivery(await file.arrayBuffer(), key, context, metadata);
  assert.equal(output.size, fileLimit);
});
