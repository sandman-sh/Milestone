import { createPublicClient, createWalletClient, custom, erc20Abi, formatUnits, getAddress, http, isAddress } from 'viem';
import { arc as arcMainnet, arcTestnet } from 'viem/chains';
import escrow from './escrow.generated.json';
import { switchArc } from './wallet';
import { networks } from './networks';

export { message, short } from './wallet';

export const usdc = '0x3600000000000000000000000000000000000000';
const clients = {
  testnet: createPublicClient({ chain: arcTestnet, transport: http(networks.testnet.arcRpc) }),
  mainnet: createPublicClient({ chain: arcMainnet, transport: http(networks.mainnet.arcRpc) }),
};
export const arcFor = (network) => clients[network];
export const escrowAbi = escrow.abi;
export const same = (a, b) => a?.toLowerCase() === b?.toLowerCase();
export const dollars = (units) => {
  const [whole, decimal] = formatUnits(units, 6).split('.');
  return `$${BigInt(whole).toLocaleString('en-US')}.${(decimal || '').padEnd(2, '0')}`;
};
export const dateText = (seconds) => new Date(Number(seconds) * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });

async function checkArcChain(network) {
  const arc = arcFor(network);
  if (await arc.getChainId() !== arc.chain.id) throw new Error(`The RPC is not connected to ${networks[network].arcLabel}.`);
  return arc;
}

export async function verifiedEscrow(network, address) {
  if (!isAddress(address ?? '')) throw new Error('This project link has an invalid contract address.');
  const arc = await checkArcChain(network);
  const bytecode = await arc.getCode({ address });
  if (!same(bytecode, escrow.runtime)) throw new Error('This address does not contain the Milestone escrow contract.');
  const token = await readEscrow(network, address, 'token');
  if (!same(token, usdc)) throw new Error(`This escrow does not use ${networks[network].arcLabel} USDC.`);
  return getAddress(address);
}

export function readEscrow(network, address, functionName, args = []) {
  return arcFor(network).readContract({ address, abi: escrow.abi, functionName, args });
}

export async function walletBalance(network, account) {
  const arc = await checkArcChain(network);
  return arc.readContract({ address: usdc, abi: erc20Abi, functionName: 'balanceOf', args: [account] });
}

export async function writeEscrow(session, address, functionName, args, announce) {
  return write(session, { address, abi: escrow.abi, functionName, args }, announce);
}

async function write(session, input, announce) {
  const arc = await checkArcChain(session.network);
  await switchArc(session.provider, session.network);
  const account = getAddress(session.account);
  const wallet = createWalletClient({ chain: arc.chain, account, transport: custom(session.provider) });
  const { request } = await arc.simulateContract({ ...input, account });
  const hash = await wallet.writeContract(request);
  announce(hash);
  const receipt = await arc.waitForTransactionReceipt({ hash, timeout: 120000 });
  if (receipt.status !== 'success') throw new Error('The Arc transaction reverted.');
  return receipt;
}

export async function fundEscrow(session, address, id, index, amount, announce) {
  const arc = arcFor(session.network);
  const [allowance, balance] = await Promise.all([
    arc.readContract({ address: usdc, abi: erc20Abi, functionName: 'allowance', args: [session.account, address] }),
    walletBalance(session.network, session.account),
  ]);
  if (balance <= amount) throw new Error(`Add USDC on ${networks[session.network].arcLabel} to cover the milestone and network fees.`);
  if (allowance < amount) {
    await write(session, { address: usdc, abi: erc20Abi, functionName: 'approve', args: [address, amount] }, announce);
  }
  return writeEscrow(session, address, 'fund', [id, index], announce);
}

export async function deployEscrow(session, announce) {
  const arc = await checkArcChain(session.network);
  await switchArc(session.provider, session.network);
  if (await arc.getBalance({ address: session.account }) === 0n) throw new Error(session.network === 'testnet' ? 'Get test USDC from the Circle faucet before deploying.' : 'Add Arc Mainnet USDC to cover the deployment fee.');
  const wallet = createWalletClient({ chain: arc.chain, account: getAddress(session.account), transport: custom(session.provider) });
  const hash = await wallet.deployContract({ abi: escrow.abi, bytecode: escrow.bytecode, args: [usdc] });
  announce(hash);
  const receipt = await arc.waitForTransactionReceipt({ hash, timeout: 120000 });
  if (receipt.status !== 'success' || !receipt.contractAddress) throw new Error('Arc did not deploy the escrow contract.');
  return verifiedEscrow(session.network, receipt.contractAddress);
}
