import React, { useMemo, useState } from 'react';
import { createDAppKit, DAppKitProvider, useCurrentAccount, useWallets } from '@mysten/dapp-kit-react';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { MAINNET_SEAL_COMMITTEE } from '@arcadiasystems/morse-sdk';
import { MorseFilesProvider, downloadErrorMessage, uploadErrorMessage, useFileDownload, useFileUpload, useMorseFiles } from '@arcadiasystems/morse-uploader';
import walrusWasmUrl from '@mysten/walrus-wasm/web/walrus_wasm_bg.wasm?url';
import { ArrowUpRight, Download, LockKeyhole, Upload, Wallet } from 'lucide-react';
import { hexToBytes, toHex } from 'viem';
import { dateText, message, short } from './arc';
import { mainnetSealProxy, networks } from './networks';

const clients = new Map();
const mainnetSealServers = mainnetSealProxy && MAINNET_SEAL_COMMITTEE.map((server) => ({ ...server, aggregatorUrl: mainnetSealProxy }));
const fileLimit = 25 * 1024 * 1024;

function storageClient(network) {
  if (!clients.has(network)) {
    const config = networks[network];
    const sui = new SuiGrpcClient({ network, baseUrl: config.suiRpc });
    const storageKey = network === 'testnet' ? 'milestone:sui-wallet' : 'milestone:sui-wallet:mainnet';
    const kit = createDAppKit({ networks: [network], createClient: () => sui, slushWalletConfig: null, storageKey });
    const walrusWriteConfig = { wasmUrl: walrusWasmUrl, uploadRelay: { host: config.walrusRelay, sendTip: { max: 10_000_000 } } };
    clients.set(network, { sui, kit, walrusWriteConfig });
  }
  return clients.get(network);
}

export default function Storage({ network, ...props }) {
  if (network === 'mainnet' && !mainnetSealServers) return <p className="notice" role="status">Encrypted mainnet delivery requires a configured Seal key service.</p>;
  const client = storageClient(network);
  return <DAppKitProvider dAppKit={client.kit}><StorageConnection network={network} client={client} {...props} /></DAppKitProvider>;
}

function StorageConnection({ network, client, ...props }) {
  const { kit } = client;
  const config = networks[network];
  const account = useCurrentAccount();
  const wallets = useWallets();
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const [working, setWorking] = useState(false);
  const compatible = wallets.filter((wallet) => wallet.chains.includes(`sui:${network}`));

  async function connect(wallet) {
    setPending(true);
    setError('');
    try { await kit.connectWallet({ wallet }); }
    catch (cause) { setError(message(cause)); }
    finally { setPending(false); }
  }

  if (!account) return <div className="storage-box">
    <h3><Wallet size={19} /> {config.suiLabel} wallet</h3><p>Connect your Sui wallet to {props.mode === 'link' ? 'receive encrypted deliveries' : props.mode === 'upload' ? 'store the encrypted delivery' : 'decrypt this delivery'}.</p>
    {compatible.map((wallet) => <button key={wallet.name} className="button button-small" disabled={pending} onClick={() => connect(wallet)}>{wallet.name}<ArrowUpRight size={16} /></button>)}
    {!compatible.length && <p>Switch your wallet to {config.suiLabel} or <a href="https://slush.app/" target="_blank" rel="noreferrer">get Slush</a>, then reload.</p>}
    {error && <p className="notice error" role="alert">{error}</p>}
  </div>;

  return <div className="storage-box">
    <div className="row between wrap"><span className="network"><span className="status-dot" /> {config.suiLabel} · {short(account.address)}</span><button className="button button-small" disabled={working || props.busy} onClick={() => kit.disconnectWallet()}>Switch wallet</button></div>
    {props.mode === 'link' ? <><p>This address can open the project's deliveries. Verify it before linking because the project keeps this recipient.</p><button className="button button-purple" disabled={props.busy} onClick={() => props.onLink(account.address)}>Link this Sui wallet <ArrowUpRight size={17} /></button></> : <MorseSetup key={account.address} network={network} client={client} account={account} onWork={setWorking} {...props} />}
  </div>;
}

function MorseSetup({ network, client, account, mode, ...props }) {
  const { kit, sui, walrusWriteConfig } = client;
  const callbacks = useMemo(() => ({
    signTransaction: ({ transaction }) => kit.signTransaction({ transaction, account, network }),
    signPersonalMessage: ({ message }) => kit.signPersonalMessage({ message, account, network }),
    signAndExecuteTransaction: async ({ transaction }) => {
      const result = await kit.signAndExecuteTransaction({ transaction, account, network });
      if (result.$kind === 'FailedTransaction') throw new Error('The Sui transaction failed. Check your SUI and WAL balance and retry.');
      return { digest: result.Transaction.digest };
    },
  }), [account, kit, network]);
  const setup = useMorseFiles({ network, account, callbacks, suiClient: sui, walrusWriteConfig, sealKeyServers: network === 'mainnet' ? mainnetSealServers : undefined });
  if (setup.status === 'error') return <p role="alert" className="notice error">{message(setup.error)}</p>;
  if (!setup.handles || setup.status !== 'ready') return <p role="status">Preparing Morse…</p>;
  if (!setup.handles.seal) return <p role="alert" className="notice error">Morse could not initialize the Seal key service for this network.</p>;
  return <MorseFilesProvider value={setup.handles}>{mode === 'upload' ? <UploadDelivery network={network} {...props} /> : <DownloadDelivery network={network} {...props} />}</MorseFilesProvider>;
}

function UploadDelivery({ network, recipient, onUpload, onWork, busy }) {
  const [file, setFile] = useState(null);
  const [error, setError] = useState('');
  const { upload, status, phase } = useFileUpload();
  const uploading = status === 'uploading';
  const epochs = network === 'mainnet' ? 4 : 53;

  async function send(event) {
    event.preventDefault();
    setError('');
    if (!file || file.size > fileLimit || !file.size) { setError('Choose a file between 1 byte and 25 MB. Use a ZIP for multiple files.'); return; }
    onWork(true);
    try {
      const result = await upload({ file, encrypt: true, recipients: [recipient], epochs });
      if (!result.encrypted || !result.sealIdPrefix || !result.sealNonce) throw new Error('Morse did not return an encrypted delivery.');
      await onUpload({ fileId: result.fileId, blobId: result.blobId, sealPrefix: toHex(result.sealIdPrefix), sealNonce: toHex(result.sealNonce) });
    } catch (cause) {
      const issue = uploadErrorMessage(cause, network);
      setError(issue.description || message(cause));
    } finally { onWork(false); }
  }

  return <form className="upload-form" onSubmit={send}>
    <label className="file-picker"><Upload size={20} /><span>{file?.name || 'Choose a deliverable'}</span><input type="file" onChange={(event) => setFile(event.target.files[0])} disabled={busy || uploading} /></label>
    <p className="inline-hint">One file up to 25 MB. Use a ZIP to send a folder. File contents are encrypted and filenames are public. Uploads use <a href="https://docs.wal.app/docs/getting-started" target="_blank" rel="noreferrer">{network === 'mainnet' ? 'real SUI and WAL' : 'test SUI and WAL'}</a> and request {epochs} storage epochs.</p>
    {error && <p className="notice error" role="alert">{error}</p>}
    <button className="button button-purple" type="submit" disabled={busy || uploading || !file}>{uploading ? 'Encrypting and storing…' : 'Upload private delivery'} <LockKeyhole size={17} /></button>
    {uploading && <p role="status">{phase ? `Morse: ${phase.replaceAll('-', ' ')}. ` : ''}Check your Sui wallet for signature requests.</p>}
  </form>;
}

function DownloadDelivery({ network, delivery, onWork }) {
  const seal = useMemo(() => ({ sealIdPrefix: hexToBytes(delivery.sealPrefix), sealNonce: hexToBytes(delivery.sealNonce) }), [delivery.sealPrefix, delivery.sealNonce]);
  const { file, status, metaStatus, download, error } = useFileDownload(delivery.fileId, seal);
  return <div className="download-detail">
    <p>{file?.name || 'Encrypted deliverable'} · {dateText(delivery.submittedAt)}</p>
    {error && <p className="notice error" role="alert">{downloadErrorMessage(error).description || message(error)}</p>}
    <div className="row wrap"><button className="button button-purple" disabled={!file || status === 'loading'} onClick={() => { onWork(true); void download().catch(() => {}).finally(() => onWork(false)); }}><Download size={18} />{status === 'loading' ? 'Opening…' : metaStatus === 'loading' ? 'Loading file…' : 'Decrypt and download'}</button>
      <a className="text-link" href={`${networks[network].suiExplorer}/object/${delivery.fileId}`} target="_blank" rel="noreferrer">Morse record <ArrowUpRight size={16} /></a></div>
  </div>;
}
