import { createServer } from 'node:http';
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createPublicClient, encodeDeployData, formatEther, getAddress, getContractAddress, http, keccak256, parseEther, toHex } from 'viem';
import { arc } from 'viem/chains';
import escrow from '../src/escrow.generated.json' with { type: 'json' };

// Operator only. Never bundled with the public app. The wallet signs directly.
const host = '127.0.0.1:5196';
const origin = 'http://' + host;
const manifest = new URL('../src/shared-arc.json', import.meta.url);
const usdc = '0x3600000000000000000000000000000000000000';
const rpc = 'https://rpc.mainnet.arc.io';
const client = createPublicClient({ chain: arc, transport: http(rpc) });
const data = encodeDeployData({ abi: escrow.abi, bytecode: escrow.bytecode, args: [usdc] });
const current = () => JSON.parse(readFileSync(manifest, 'utf8'));
const token = randomUUID();
let pending = '';

async function checkChain() {
  if (await client.getChainId() !== 5042) throw new Error('Expected Arc Mainnet, chain 5042.');
}

async function quote() {
  await checkChain();
  const [units, price, fees, simulation] = await Promise.all([
    client.estimateGas({ data }), client.getGasPrice(), client.estimateFeesPerGas(), client.call({ data }),
  ]);
  if (simulation.data !== escrow.runtime) throw new Error('Simulated contract code does not match this build.');
  const gas = (units * 110n + 99n) / 100n;
  const maximum = gas * fees.maxFeePerGas;
  if (maximum > parseEther('0.1')) throw new Error('Fee cap exceeds 0.1 USDC. Wait for lower fees.');
  return {
    estimated: formatEther(units * price), maximum: formatEther(maximum), runtimeHash: keccak256(escrow.runtime),
    tx: { chainId: toHex(5042), data, value: '0x0', gas: toHex(gas),
      maxFeePerGas: toHex(fees.maxFeePerGas), maxPriorityFeePerGas: toHex(fees.maxPriorityFeePerGas) },
  };
}

async function verify(hash) {
  if (!/^0x[\da-f]{64}$/i.test(hash)) throw new Error('Invalid transaction hash.');
  await checkChain();
  const receipt = await client.waitForTransactionReceipt({ hash, timeout: 90000 });
  const tx = await client.getTransaction({ hash });
  if (receipt.transactionHash !== hash || receipt.status !== 'success' || !receipt.contractAddress ||
      tx.to !== null || tx.chainId !== 5042 || tx.value !== 0n || tx.input !== data) {
    throw new Error('This transaction did not deploy the expected Milestone contract.');
  }
  const address = getAddress(receipt.contractAddress);
  const expected = getContractAddress({ from: tx.from, nonce: BigInt(tx.nonce) });
  const [code, asset] = await Promise.all([
    client.getCode({ address }), client.readContract({ address, abi: escrow.abi, functionName: 'token' }),
  ]);
  if (address !== expected || code !== escrow.runtime || getAddress(asset) !== usdc) {
    throw new Error('Deployment address, bytecode or payment token mismatch.');
  }
  if (current().address && current().address !== address) throw new Error('Another shared escrow is already registered.');
  const deployment = { chainId: 5042, address, transactionHash: hash };
  const temp = new URL('./shared-arc.' + randomUUID() + '.tmp', manifest);
  writeFileSync(temp, JSON.stringify(deployment, null, 2) + '\n', { flag: 'wx' });
  renameSync(temp, manifest);
  console.log('Verified shared escrow', address, hash);
  return deployment;
}

if (process.argv[2]) {
  await verify(process.argv[2]);
} else if (current().address) {
  console.log('Shared escrow already registered:', current().address);
} else {
  const page = readFileSync(new URL('./deploy-arc.html', import.meta.url), 'utf8').replaceAll('__NONCE__', token);
  createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'nonce-" + token + "'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'");
    if (req.headers.host !== host) return res.writeHead(403).end();
    if (req.method === 'GET' && req.url === '/') return res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(page);
    if (req.method !== 'POST' || req.headers.origin !== origin || req.headers['x-milestone'] !== token) {
      return res.writeHead(403).end();
    }
    res.setHeader('Content-Type', 'application/json');
    try {
      if (req.url === '/quote') {
        if (current().address || pending) throw new Error('A deployment already exists or is awaiting verification.');
        return res.end(JSON.stringify(await quote()));
      }
      const match = req.url.match(/^\/verify\/(0x[0-9a-f]{64})$/);
      if (!match) return res.writeHead(404).end();
      pending = match[1];
      res.end(JSON.stringify(await verify(pending)));
    } catch (error) {
      res.writeHead(400).end(JSON.stringify({ error: error.shortMessage || error.message }));
    }
  }).listen(5196, '127.0.0.1', () => console.log('Open in your wallet browser:', origin));
}
