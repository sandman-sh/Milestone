import { deliveryNetwork } from './delivery.js';
import sharedArc from './shared-arc.json' with { type: 'json' };

export const defaultArcNetwork = 'mainnet';

export function arcNetworkForRoute(route) {
  const [pathname, query] = route.split('?');
  const params = new URLSearchParams(query);
  const network = params.get('network');
  if (network === 'mainnet' || network === 'testnet') return network;
  // Older Testnet invites omitted the network. Never reinterpret them as real payments.
  if (params.has('escrow') || /^\/app\/\d+$/.test(pathname)) return 'testnet';
  return defaultArcNetwork;
}

export function workspacePath(network, contract, id, index, view) {
  const params = new URLSearchParams({ network });
  if (contract) params.set('escrow', contract);
  if (index !== undefined) params.set('milestone', index);
  if (view) params.set('view', view);
  return `#/app${id !== undefined ? `/${id}` : ''}?${params}`;
}

export const networks = {
  testnet: {
    arcLabel: 'Arc Testnet', arcId: 5042002,
    arcRpc: import.meta.env?.VITE_ARC_RPC || 'https://rpc.testnet.arc.io',
    arcExplorer: 'https://explorer.testnet.arc.io',
    suiLabel: 'Sui Testnet', suiRpc: import.meta.env?.VITE_SUI_RPC || 'https://fullnode.testnet.sui.io:443',
    suiExplorer: 'https://testnet.suivision.xyz',
    walrusRelay: 'https://upload-relay.testnet.walrus.space',
    escrow: import.meta.env?.VITE_ESCROW_ADDRESS || '',
    defaultEscrow: '0x155b7ca4abfd1a6f8cf49c31783dd2c9048b6429',
  },
  mainnet: {
    arcLabel: 'Arc Mainnet', arcId: 5042,
    arcRpc: import.meta.env?.VITE_ARC_MAINNET_RPC || 'https://rpc.mainnet.arc.io',
    arcExplorer: 'https://explorer.arc.io',
    suiLabel: 'Sui Mainnet', suiRpc: import.meta.env?.VITE_SUI_MAINNET_RPC || 'https://fullnode.mainnet.sui.io:443',
    suiExplorer: 'https://suivision.xyz',
    walrusRelay: 'https://upload-relay.mainnet.walrus.space',
    escrow: import.meta.env?.VITE_MAINNET_ESCROW_ADDRESS || '',
    defaultEscrow: sharedArc.chainId === 5042 ? sharedArc.address : '',
  },
};

export function workspaceEscrow(network, params, config = networks[network]) {
  const shared = config.escrow || config.defaultEscrow;
  const requested = params.get('escrow');
  // Older Testnet projects can still point to their original escrow. A Mainnet
  // invite must never silently redirect a payment to another contract or project.
  if (network === 'testnet') return { address: requested || shared, conflict: false };
  const conflict = Boolean(requested && requested.toLowerCase() !== shared.toLowerCase());
  return { address: conflict ? '' : shared, conflict };
}

async function arcRead(method, signal) {
  const response = await fetch(networks[defaultArcNetwork].arcRpc, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params: [] }),
    signal,
  });
  if (!response.ok) throw new Error('Arc RPC unavailable');
  const { result } = await response.json();
  if (!/^0x[\da-f]+$/i.test(result ?? '')) throw new Error('Invalid Arc RPC response');
  return BigInt(result);
}

export async function checkArc(signal) {
  const [chain, block] = await Promise.all([arcRead('eth_chainId', signal), arcRead('eth_blockNumber', signal)]);
  if (chain !== BigInt(networks[defaultArcNetwork].arcId)) throw new Error('Unexpected Arc network');
  return block;
}

export async function checkWalrus(signal) {
  const response = await fetch(`${networks[deliveryNetwork].walrusRelay}/v1/tip-config`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Walrus upload relay unavailable');
  const config = await response.json();
  if (!config || !('send_tip' in config)) throw new Error('Invalid Walrus relay response');
  return true;
}
