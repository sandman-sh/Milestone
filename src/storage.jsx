import React, { useMemo, useState } from 'react';
import { createDAppKit, DAppKitProvider, useCurrentAccount, useWallets } from '@mysten/dapp-kit-react';
import { SuiGrpcClient } from '@mysten/sui/grpc';
import { decryptDelivery, deliveryFormat, encryptDelivery, fileLimit, newKey, recordNetwork, storageEpochs } from './delivery';
import { checkMorse, readCiphertext } from './morse-record';
import { MorseFilesProvider, downloadErrorMessage, uploadErrorMessage, useFileDownload, useFileUpload, useMorseFiles } from '@arcadiasystems/morse-uploader';
import walrusWasmUrl from '@mysten/walrus-wasm/web/walrus_wasm_bg.wasm?url';
import { ArrowUpRight, Download, LockKeyhole, Upload, Wallet } from 'lucide-react';
import { hexToBytes } from 'viem';
import { dateText, message, short } from './arc';
import { networks } from './networks';

const clients = new Map();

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

export default function Storage({ arcNetwork, ...props }) {
  const network = recordNetwork(props.delivery, arcNetwork);
  if (props.delivery?.sealPrefix === deliveryFormat) return <KeyDownload {...props} />;
  if (props.delivery && network !== 'testnet') return <p role="alert">This legacy delivery needs its original Seal provider.</p>;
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
    {props.mode === 'link' ? <><p>Morse will list this Sui address as the recipient. You cannot change it later. You’ll also need a delivery code for each file from the freelancer.</p><button className="button button-purple" disabled={props.busy} onClick={() => props.onLink(account.address)}>Link this Sui wallet <ArrowUpRight size={17} /></button></> : <MorseSetup key={account.address} network={network} client={client} account={account} onWork={setWorking} {...props} />}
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
  const setup = useMorseFiles({ network, account, callbacks, suiClient: sui, walrusWriteConfig });
  if (setup.status === 'error') return <p role="alert" className="notice error">{message(setup.error)}</p>;
  if (!setup.handles || setup.status !== 'ready') return <p role="status">Preparing Morse…</p>;
  if (mode === 'download' && !setup.handles.seal) return <p role="alert" className="notice error">Morse could not initialize the Seal key service for this network.</p>;
  return <MorseFilesProvider value={setup.handles}>{mode === 'upload' ? <UploadDelivery sui={sui} network={network} {...props} /> : <DownloadDelivery network={network} {...props} />}</MorseFilesProvider>;
}

function saveFile(file) {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 30000);
}

function UploadDelivery({ sui, network, context, recipient, onUpload, onUploadBusy, onWork, busy }) {
  const [file, setFile] = useState(null);
  const [code, setCode] = useState('');
  const [saved, setSaved] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);
  const { upload, phase } = useFileUpload();

  function choose(next) {
    setError('');
    setFile(null);
    setCode('');
    setSaved(false);
    setConfirmed(false);
    if (!next) return;
    if (!next.size || next.size > fileLimit) return setError('Choose a file between 1 byte and 25 MB.');
    try {
      setCode(newKey());
      setFile(next);
    } catch (cause) { setError(cause.message); }
  }

  function saveKey() {
    saveFile(new File([code], file.name + '.milestone-key.txt', { type: 'text/plain' }));
    setSaved(true);
  }

  async function send(event) {
    event.preventDefault();
    if (pending || busy || !file || !saved || !confirmed) return;
    setError('');
    setPending(true);
    onWork(true);
    onUploadBusy(true);
    try {
      await checkMorse(AbortSignal.timeout(15000), sui);
      const encrypted = await encryptDelivery(file, code, context);
      // Only ciphertext reaches Morse. Its optional Seal layer is intentionally off.
      const result = await upload({ file: encrypted.file, encrypt: false, recipients: [recipient], epochs: storageEpochs, deletable: false })
        .catch(cause => { throw new Error(uploadErrorMessage(cause, network).description || message(cause)); });
      await onUpload({ fileId: result.fileId, blobId: result.blobId, sealPrefix: encrypted.sealPrefix, sealNonce: encrypted.sealNonce, digest: encrypted.digest });
    } catch (cause) {
      setError(message(cause));
    } finally {
      setPending(false);
      onWork(false);
      onUploadBusy(false);
    }
  }

  return <form className="upload-form" onSubmit={send}>
    <label className="file-picker"><Upload size={20} />Choose a deliverable · up to 25 MB<input type="file" onChange={(event) => choose(event.target.files[0])} disabled={busy || pending} /></label>
    <p>Morse stores the encrypted file on Walrus Mainnet for {storageEpochs} epochs (about eight weeks). Uploads cost real SUI and WAL, even with test USDC.</p>
    {file && <div className="delivery-key">
      <h3>Save this version’s delivery key</h3>
      <p>Send the key file to your client in a private message. Anyone with the key can open the delivery. Milestone can’t recover it. Never post it on Arc.</p>
      <button type="button" className="button button-small" disabled={pending} onClick={saveKey}><Download size={16} />{saved ? 'Save key again' : 'Save delivery key'}</button>
      {saved && <label className="key-confirm"><input type="checkbox" checked={confirmed} disabled={pending} onChange={(event) => setConfirmed(event.target.checked)} />I have saved the key and will share it privately.</label>}
    </div>}
    {error && <p className="notice error" role="alert">{error}</p>}
    <button className="button button-purple" disabled={busy || pending || !confirmed}>{pending ? 'Encrypting and storing…' : 'Upload private delivery'} <LockKeyhole size={17} /></button>
    {pending && <p role="status">{phase ? 'Morse: ' + phase.replaceAll('-', ' ') + '. ' : ''}Check your Sui wallet for signature requests.</p>}
  </form>;
}

function KeyDownload({ delivery, context }) {
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);

  async function open(event) {
    event.preventDefault();
    if (pending) return;
    setPending(true);
    setDone(false);
    setError('');
    try {
      const keyFile = event.currentTarget.elements.keyFile.files[0];
      if (!code && keyFile?.size > 128) throw new Error('Choose the small .milestone-key.txt file.');
      const key = (code || await keyFile?.text() || '').trim();
      if (!/^ms1-[a-f0-9]{64}$/.test(key)) throw new Error('Provide the delivery key file or paste the full ms1- code.');
      const bytes = await readCiphertext(delivery, AbortSignal.timeout(90000));
      saveFile(await decryptDelivery(bytes, key, context, delivery));
      setDone(true);
      setCode('');
    } catch (cause) {
      setError(message(cause));
    } finally { setPending(false); }
  }

  return <form className="storage-box" onSubmit={open} autoComplete="off">
    <h3><LockKeyhole size={18} /> Open private delivery</h3>
    <p>Use the key the freelancer shared privately for this version. Decryption happens on this device. Never enter a wallet secret or recovery phrase.</p>
    <label className="file-picker">Delivery key file<input type="file" name="keyFile" accept=".txt" disabled={pending || !!code} /></label>
    <label className="delivery-code">Or paste the delivery code<input type="password" autoComplete="new-password" spellCheck={false} value={code} placeholder="ms1-…" disabled={pending} onChange={event => setCode(event.target.value)} /></label>
    {error && <p className="notice error" role="alert">{error}</p>}
    {done && <p role="status">File authenticated. Download started.</p>}
    <div className="row wrap"><button className="button button-purple" disabled={pending}><Download size={18} />{pending ? 'Opening…' : 'Decrypt and download'}</button>
      <a className="text-link" href={networks.mainnet.suiExplorer + '/object/' + delivery.fileId} target="_blank" rel="noreferrer">Morse record <ArrowUpRight size={16} /></a></div>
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
