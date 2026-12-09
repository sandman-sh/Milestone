import { networks } from './networks';

export const short = (value) => `${value.slice(0, 6)}…${value.slice(-4)}`;

export function message(error) {
  if (error?.code === 4001 || error?.walk?.((cause) => cause.code === 4001)) return 'You declined the wallet request. You can try again.';
  return error?.shortMessage || error?.message || 'Something went wrong. Please try again.';
}

export async function connectArc(provider, network) {
  await provider.request({ method: 'eth_requestAccounts' });
  await switchArc(provider, network);
  const [account] = await provider.request({ method: 'eth_accounts' });
  if (!/^0x[\da-f]{40}$/i.test(account ?? '')) throw new Error(`The wallet did not share an account on ${networks[network].arcLabel}.`);
  return account;
}

export async function switchArc(provider, network) {
  const config = networks[network];
  const chainId = `0x${config.arcId.toString(16)}`;
  const correctChain = async () => Number(await provider.request({ method: 'eth_chainId' })) === config.arcId;
  if (await correctChain()) return;
  const requestSwitch = () => provider.request({ method: 'wallet_switchEthereumChain', params: [{ chainId }] });
  try { await requestSwitch(); }
  catch (error) {
    if (error.code !== 4902 && error.data?.originalError?.code !== 4902) throw error;
    await provider.request({ method: 'wallet_addEthereumChain', params: [{
      chainId, chainName: config.arcLabel, nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 18 },
      rpcUrls: [config.arcRpc], blockExplorerUrls: [config.arcExplorer],
    }] });
    if (!(await correctChain())) await requestSwitch();
  }
  if (!(await correctChain())) throw new Error(`Switch your wallet to ${config.arcLabel} to continue.`);
}
