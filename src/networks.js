export const networks = {
  testnet: {
    arcLabel: 'Arc Testnet', arcId: 5042002,
    arcRpc: import.meta.env.VITE_ARC_RPC || 'https://rpc.testnet.arc.io',
    arcExplorer: 'https://explorer.testnet.arc.io',
    suiLabel: 'Sui Testnet', suiRpc: import.meta.env.VITE_SUI_RPC || 'https://fullnode.testnet.sui.io:443',
    suiExplorer: 'https://testnet.suivision.xyz',
    walrusRelay: 'https://upload-relay.testnet.walrus.space',
    escrow: import.meta.env.VITE_ESCROW_ADDRESS || '',
    defaultEscrow: '0x155b7ca4abfd1a6f8cf49c31783dd2c9048b6429',
  },
  mainnet: {
    arcLabel: 'Arc Mainnet', arcId: 5042,
    arcRpc: import.meta.env.VITE_ARC_MAINNET_RPC || 'https://rpc.mainnet.arc.io',
    arcExplorer: 'https://explorer.arc.io',
    suiLabel: 'Sui Mainnet', suiRpc: import.meta.env.VITE_SUI_MAINNET_RPC || 'https://fullnode.mainnet.sui.io:443',
    suiExplorer: 'https://suivision.xyz',
    walrusRelay: 'https://upload-relay.mainnet.walrus.space',
    escrow: import.meta.env.VITE_MAINNET_ESCROW_ADDRESS || '',
    defaultEscrow: '',
  },
};

function sealProxyAddress(value) {
  if (!value) return null;
  try {
    const url = new URL(value, globalThis.location?.origin);
    if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
    return url.href.replace(/\/$/, '');
  } catch { return null; }
}

export const mainnetSealProxy = sealProxyAddress(import.meta.env.VITE_MAINNET_SEAL_PROXY_URL);

async function arcRead(method, signal) {
  const response = await fetch(networks.testnet.arcRpc, {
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
  if (chain !== BigInt(networks.testnet.arcId)) throw new Error('Unexpected Arc network');
  return block;
}

export async function checkWalrus(signal) {
  const response = await fetch(`${networks.testnet.walrusRelay}/v1/tip-config`, { signal, cache: 'no-store' });
  if (!response.ok) throw new Error('Walrus upload relay unavailable');
  const config = await response.json();
  if (!config || !('send_tip' in config)) throw new Error('Invalid Walrus relay response');
  return true;
}
