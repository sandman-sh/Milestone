import { morseConfig, RpcRecipientFilesReader } from '@arcadiasystems/morse-sdk';
import { SuiGrpcClient } from '@mysten/sui/grpc';

const config = morseConfig({ network: 'testnet' });
const client = new SuiGrpcClient({ network: config.network, baseUrl: import.meta.env.VITE_SUI_RPC || config.rpcUrl });
const reader = RpcRecipientFilesReader.fromConfig(client, config);

export async function readMorseRecord(id, signal) {
  const file = await reader.getRecipientFile(id, signal);
  const prefix = await reader.getRecipientFileSealPrefix(id, signal);
  return { name: file.name, blobId: file.blobId, encrypted: Boolean(prefix) };
}
