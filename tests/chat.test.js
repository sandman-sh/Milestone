import test from 'node:test';
import assert from 'node:assert/strict';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { hello, projectRoom, secureChannel, signSession } from '../src/chat/crypto.js';
import { historyRows } from '../src/chat/history.js';
import { decryptDelivery, deliveryContext, encryptDelivery, newKey } from '../src/delivery.js';

const wallet = () => privateKeyToAccount(generatePrivateKey());
const client = wallet();
const freelancer = wallet();
const project = {
  origin: 'https://milestone.example', chainId: 5042, contract: wallet().address,
  id: 42n, client: client.address, freelancer: freelancer.address,
};
const room = (user, changes) => projectRoom({ ...project, ...changes, account: user.address });
const start = (user, changes) => signSession(room(user, changes), message => user.signMessage({ message }));

async function connect(a, b) {
  const first = hello(a);
  const second = hello(b);
  return Promise.all([secureChannel(a, first, second), secureChannel(b, second, first)]);
}

test('only project wallets can join and each wallet must sign its own session', async () => {
  assert.throws(() => room(wallet()), /participant/);
  assert.throws(() => room(client, { freelancer: client.address }), /participant/);
  assert.equal(room(client).id, room(freelancer).id);
  await assert.rejects(signSession(room(client), message => freelancer.signMessage({ message })), /connected Arc wallet/);
});

test('chat rejects expired signatures, modified public keys and sessions from another project or deployment', async () => {
  const c = await start(client);
  const f = await start(freelancer);
  const check = remote => secureChannel(c, hello(c), remote);
  await assert.rejects(check({ ...hello(f), expires: Date.now() - 1 }));
  await assert.rejects(check({ ...hello(f), pub: c.pub }));
  await assert.rejects(check({ ...hello(f), expires: f.expires + 1 }));
  for (const changed of [{ chainId: 5042002 }, { contract: wallet().address }, { id: 41n }, { origin: 'https://elsewhere.example' }]) {
    await assert.rejects(check(hello(await start(freelancer, changed))));
  }
});

test('chat rejects altered, reflected, replayed and out-of-order messages even after reconnect', async () => {
  const c = await start(client);
  const f = await start(freelancer);
  const [a, b] = await connect(c, f);
  const payload = { type: 'text', text: 'Ready for review?' };
  const first = await a.seal(payload);
  const next = await a.seal({ type: 'typing' });
  await assert.rejects(a.open(first));
  await assert.rejects(b.open(first.slice(0, -2) + (first.endsWith('00') ? 'ff' : '00')));
  await assert.rejects(b.open(next));
  assert.deepEqual(await b.open(first), payload);
  await assert.rejects(b.open(first));
  assert.deepEqual(await b.open(next), { type: 'typing' });
  assert.deepEqual(await a.open(await b.seal(payload)), payload);
  const [a2, b2] = await connect(c, f);
  await assert.rejects(b2.open(first));
  assert.deepEqual(await b2.open(await a2.seal(payload)), payload);
});

test('a key sent through chat opens the encrypted delivery only in its original context', async () => {
  const [receiver, sender] = await connect(await start(client), await start(freelancer));
  const context = deliveryContext(project.chainId, project.contract, project.id, 0, '0x' + 'ab'.repeat(32));
  const code = newKey();
  const delivery = await encryptDelivery(new File(['hello'], 'proof.txt'), code, context);
  const bytes = await delivery.file.arrayBuffer();
  const fileId = '0x' + 'ca'.repeat(32);
  const wire = await sender.seal({ type: 'key', fileId, code });
  assert.ok(!wire.includes(code) && !wire.includes(fileId.slice(2)));
  const received = await receiver.open(wire);
  assert.equal(received.fileId, fileId);
  const file = await decryptDelivery(bytes, received.code, context, delivery);
  assert.equal(file.name, 'proof.txt');
  assert.equal(await file.text(), 'hello');
  await assert.rejects(decryptDelivery(bytes, received.code, context + 'other', delivery));
});

test('local history keeps 100 texts and excludes key cards, codes and unexpected fields', () => {
  const code = newKey();
  const texts = Array.from({ length: 105 }, (_, id) => ({ type: 'text', id, text: 'OK', code, state: 'sending' }));
  const saved = historyRows([...texts, { type: 'key', code }, { type: 'text', text: 'key ' + code }]);
  assert.equal(saved.length, 100);
  assert.equal(saved[0].id, 5);
  assert.equal(saved[0].state, 'unconfirmed');
  assert.ok(!JSON.stringify(saved).includes(code));
});
