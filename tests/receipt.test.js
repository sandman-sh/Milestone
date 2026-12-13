import { test } from 'node:test';
import assert from 'node:assert/strict';
import { prepareReceipt, receiptAmount } from '../src/receipt.js';

const address = '0x' + '22'.repeat(20);
const amount = 12_340_001n;
const milestone = { title: 'Final files', fundedBlock: 10n, amount };
const project = { title: 'Design review', client: '0x' + '33'.repeat(20), freelancer: '0x' + '44'.repeat(20) };
const data = { project, network: 'testnet', contract: address, id: 0n, index: 1, usdc: '0x' + '55'.repeat(20) };
const fund = {
  address, eventName: 'Funded', blockNumber: 10n, blockHash: '0x' + '11'.repeat(32),
  transactionHash: '0x' + 'aa'.repeat(32), args: { amount, projectId: 0n, milestoneId: 1n },
};
const payout = {
  ...fund, eventName: 'Paid', blockNumber: 11n, blockHash: '0x' + '12'.repeat(32),
  transactionHash: '0x' + 'bb'.repeat(32),
};
const rpc = {
  getBlock: async ({ blockHash }) => ({ number: blockHash === fund.blockHash ? 10n : 11n, hash: blockHash, timestamp: 1704067200n }),
};

test('receipt preserves all six USDC decimals without rounding or floating point loss', () => {
  assert.equal(receiptAmount(1n), '0.000001');
  assert.equal(receiptAmount(10_000n), '0.01');
  assert.equal(receiptAmount(100_000n), '0.10');
  assert.equal(receiptAmount(123456789123456789n), '123,456,789,123.456789');
});

test('funding receipt identifies held funds and links to the Testnet deposit', async () => {
  const receipt = await prepareReceipt({ ...data, item: { ...milestone, status: 2, settledBlock: 0n }, records: { fund } }, rpc);
  assert.equal(receipt.transfers.length, 1);
  assert.equal(receipt.last.status, 'In escrow');
  assert.equal(receipt.last.url, 'https://explorer.testnet.arc.io/tx/' + fund.transactionHash);
  assert.equal(receipt.last.date, '01 Jan 2024 · 00:00:00 UTC');
  assert.equal(receipt.filename, 'milestone-testnet-0-2-funded.png');
});

for (const [status, eventName, recipient] of [[4, 'Paid', 'Freelancer'], [5, 'Refunded', 'Client']]) {
  test(eventName + ' receipt uses the settlement transaction and displays the amount once as the total', async () => {
    const records = { fund, settled: { ...payout, eventName } };
    const item = { ...milestone, status, settledBlock: 11n };
    const receipt = await prepareReceipt({ ...data, item, records, network: 'mainnet' }, rpc);
    assert.equal(receipt.last.status, eventName);
    assert.equal(receipt.amount, '12.340001');
    assert.equal(receipt.last.route, 'Escrow → ' + recipient);
    assert.equal(receipt.last.url, 'https://explorer.arc.io/tx/' + payout.transactionHash);
    assert.deepEqual(receipt.transfers.map(t => t.hash), [fund.transactionHash, payout.transactionHash]);
    assert.equal(receipt.filename, 'milestone-mainnet-0-2-' + eventName.toLowerCase() + '.png');
  });
}

test('an incomplete or mismatched event cannot produce a payment receipt', async () => {
  const item = { ...milestone, status: 4, settledBlock: 11n };
  for (const settled of [null, { ...payout, removed: true }, { ...payout, args: { ...payout.args, amount: 1n } }, { ...payout, eventName: 'Refunded' }]) {
    await assert.rejects(prepareReceipt({ ...data, item, records: { fund, settled } }, rpc), /incomplete/);
  }
});
