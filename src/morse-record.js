import { HttpAggregatorReadAdapter, morseConfig, RpcRecipientFilesReader } from '@arcadiasystems/morse-sdk';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { ciphertextLimit, deliveryNetwork, deliveryType } from './delivery.js';
import { networks } from './networks.js';

const mainnetId = '4btiuiMPvEENsttpZC7CZ53DruC3MAgfznDbASZ7DR6S';

export async function checkMorse(signal, client) {
  const config = morseConfig({ network: deliveryNetwork });
  const sui = client ?? new SuiGrpcClient({ network: config.network, baseUrl: networks[config.network].suiRpc });
  const [{ chainIdentifier }, { object }] = await Promise.all([
    sui.getChainIdentifier({ signal }), sui.getObject({ objectId: config.registryId, signal }),
  ]);
  if (chainIdentifier !== mainnetId || object.type !== config.originalPackageId + '::publication::PublicationRegistry') {
    throw new Error('Check the Sui Mainnet RPC and Morse registry before uploading.');
  }
  return object.objectId;
}

function services(network) {
  const config = morseConfig({ network });
  const client = new SuiGrpcClient({ network, baseUrl: networks[network].suiRpc });
  return { config, client, reader: RpcRecipientFilesReader.fromConfig(client, config) };
}

export async function readMorseRecord(id, signal, network = deliveryNetwork) {
  const { reader } = services(network);
  const file = await reader.getRecipientFile(id, signal);
  const prefix = await reader.getRecipientFileSealPrefix(id, signal);
  const protection = prefix ? 'Seal encrypted' : file.contentType === deliveryType ? 'Milestone encrypted file' : 'No Seal policy';
  return { name: file.name, blobId: file.blobId, protection, network };
}

export async function readCiphertext(delivery, signal) {
  const { config, client, reader } = services(deliveryNetwork);
  const record = await reader.getRecipientFile(delivery.fileId, signal);
  if (record.blobId !== delivery.blobId || record.contentType !== deliveryType ||
      record.name !== 'milestone-' + delivery.sealNonce.slice(2) + '.msenc' || record.size > ciphertextLimit) {
    throw new Error('This Morse record does not match the submitted delivery.');
  }
  const bytes = await HttpAggregatorReadAdapter.fromMorseConfig(config, client).readBlob(record.blobId, { signal });
  if (bytes.length !== record.size) throw new Error('Walrus returned an incomplete delivery.');
  return bytes;
}
