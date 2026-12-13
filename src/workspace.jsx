import React, { lazy, Suspense, useEffect, useState } from 'react';
import { ArrowLeft, ArrowRight, ArrowUpRight, CircleDollarSign, Clipboard, Download, FileCheck2, Layers3, LockKeyhole, Plus, RefreshCw } from 'lucide-react';
import { formatUnits, getAddress, isAddress, parseEventLogs, parseUnits, zeroHash } from 'viem';
import { arcFor, dateText, deployEscrow, dollars, escrowAbi, fundEscrow, message, readEscrow, same, short, usdc, verifiedEscrow, walletBalance, writeEscrow } from './arc';
import { DueDate, ProjectDashboard, views } from './dashboard';
import { networks } from './networks';
import { ciphertextDigest, deliveryFormat, recordNetwork } from './delivery';

const Storage = lazy(() => import('./storage'));
const faucet = 'https://faucet.circle.com/';
const types = ['Awaiting funds', 'Funded', 'In review', 'Revision requested', 'Paid', 'Refunded'];
const pageSize = 12;
const path = (network, contract, id, index, view) => {
  const params = new URLSearchParams();
  if (network === 'mainnet') params.set('network', network);
  if (contract) params.set('escrow', contract);
  if (index !== undefined) params.set('milestone', index);
  if (view) params.set('view', view);
  return `#/app${id !== undefined ? `/${id}` : ''}${params.size ? `?${params}` : ''}`;
};
const go = (network, contract, id) => { window.location.hash = path(network, contract, id); };

function useResource(key, loader, revision = 0) {
  const [state, setState] = useState({ key: null, data: null, error: '' });
  useEffect(() => {
    if (!key) return;
    let alive = true;
    loader().then((data) => { if (alive) setState({ key, data, error: '' }); }).catch((error) => {
      if (alive) setState((previous) => ({ key, data: previous.key === key ? previous.data : null, error: message(error) }));
    });
    return () => { alive = false; };
  }, [key, revision]);
  return state.key === key ? state : { data: null, error: '' };
}

function Notice({ error, children }) {
  return <div className={`notice ${error ? 'error' : ''}`} role={error ? 'alert' : 'status'}>{children}</div>;
}

function Status({ state }) { return <span className={`status status-${state}`}>{types[state]}</span>; }

function Invite({ network, contract, id }) {
  const [copied, setCopied] = useState(false);
  const url = new URL(path(network, contract, id), window.location.href).href;
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setCopied(true); }
    catch { setCopied(false); window.prompt('Copy this project invite link', url); }
  };
  return <button className="button button-small" onClick={copy}><Clipboard size={17} /> {copied ? 'Invite link copied' : 'Copy invite link'}</button>;
}

function WalletSummary({ network, account, stamp }) {
  const [copied, setCopied] = useState(false);
  const { data, error } = useResource(account, () => walletBalance(network, account), stamp);

  async function copy() {
    try { await navigator.clipboard.writeText(account); setCopied(true); }
    catch { window.prompt('Copy your Arc wallet address', account); }
  }

  return <div className="wallet-summary"><CircleDollarSign size={21} aria-hidden="true" /><div><strong>{networks[network].arcLabel} USDC</strong><span> · {error ? 'Balance unavailable' : data === null ? 'Checking balance…' : `${dollars(data)} USDC`}</span></div><button className="button button-small wallet-copy" onClick={copy}><Clipboard size={15} /> {copied ? 'Address copied' : 'Copy wallet address'}</button>{network === 'testnet' && <a className="text-link" href={faucet} target="_blank" rel="noreferrer">Get test USDC <ArrowUpRight size={15} /></a>}</div>;
}

export default function Workspace({ route, session, onBusyChange }) {
  const { network } = session;
  const config = networks[network];
  const explorer = config.arcExplorer;
  const escrowKey = network === 'testnet' ? 'milestone:escrow' : 'milestone:escrow:mainnet';
  const [pathname, query = ''] = route.split('?');
  const idParam = pathname.split('/')[2];
  const id = idParam && /^\d{1,60}$/.test(idParam) ? BigInt(idParam) : null;
  const params = new URLSearchParams(query);
  const requestedRole = params.get('view');
  const target = params.get('milestone');
  const [local, setLocal] = useState(() => localStorage.getItem(escrowKey) || '');
  const selected = params.get('setup') === '1' ? '' : params.get('escrow') || config.escrow || local || config.defaultEscrow;
  const [stamp, setStamp] = useState(0);
  const [busy, setBusy] = useState('');
  const [uploading, setUploading] = useState(false);
  useEffect(() => {
    onBusyChange(Boolean(busy || uploading));
    return () => onBusyChange(false);
  }, [busy, uploading, onBusyChange]);
  const [actionError, setActionError] = useState('');
  const [tx, setTx] = useState('');
  const [complete, setComplete] = useState('');
  const verified = useResource(selected, () => verifiedEscrow(network, selected), stamp);
  const contract = verified.data;
  const refresh = () => setStamp((value) => value + 1);

  useEffect(() => {
    const timer = setInterval(() => { if (!document.hidden) setStamp((value) => value + 1); }, 10000);
    const focus = () => setStamp((value) => value + 1);
    window.addEventListener('focus', focus);
    return () => { clearInterval(timer); window.removeEventListener('focus', focus); };
  }, []);

  async function run(label, action, success) {
    if (busy) return;
    setBusy(label);
    setTx('');
    setActionError('');
    setComplete('');
    try { const result = await action(setTx); success?.(result); setComplete('Confirmed on Arc.'); }
    catch (error) { setActionError(message(error)); }
    finally { setBusy(''); refresh(); }
  }

  function save(address) {
    localStorage.setItem(escrowKey, address);
    setLocal(address);
    go(network, address);
  }

  const alert = <>{actionError && <Notice error>{actionError}</Notice>}{(busy || complete || tx) && <Notice>{busy ? `${busy}…` : complete} {tx && <a href={`${explorer}/tx/${tx}`} target="_blank" rel="noreferrer">View transaction <ArrowUpRight size={15} /></a>}</Notice>}</>;

  return <main className="app-content" id="main">
    <WalletSummary key={session.account} network={network} account={session.account} stamp={stamp} />
    <Notice><LockKeyhole size={17} /> Sui &amp; Walrus Mainnet · Morse uploads cost real SUI and WAL. {network === 'mainnet' ? 'Payments use real USDC.' : 'Payments use Arc Testnet USDC.'}</Notice>
    {verified.error && <Notice error>{verified.error} <button className="button button-small" onClick={refresh}><RefreshCw size={15} /> Retry</button> {selected !== (config.escrow || config.defaultEscrow) && <button className="button button-small" onClick={() => { localStorage.removeItem(escrowKey); setLocal(''); go(network); }}>Return to workspace</button>}</Notice>}
    {alert}
    {!selected && <section className="panel empty setup-panel"><span className="step-icon"><Layers3 /></span><span className="section-label">FIRST TIME SETUP</span><h1>Set up your workspace.</h1><p>Deploy Milestone’s escrow on {config.arcLabel}. You can reuse it for every project and send clients an invite link to join.</p><div className="row wrap center"><button className="button button-purple" disabled={!!busy} onClick={() => run('Deploying escrow', (announce) => deployEscrow(session, announce), save)}>Deploy {network} escrow <ArrowUpRight size={19} /></button>{network === 'testnet' && <a className="text-link" href={faucet} target="_blank" rel="noreferrer">Get test USDC <ArrowUpRight size={17} /></a>}</div></section>}
    {selected && !contract && !verified.error && <p role="status">Checking the escrow on {config.arcLabel}…</p>}
    {contract && id === null && !idParam && <ProjectList key={`${contract}:${requestedRole}`} {...{ contract, session, stamp, run, busy, refresh, requestedRole }} />}
    {contract && id !== null && <ProjectDetail setUploading={setUploading} uploading={uploading} key={`${contract}:${id}`} {...{ contract, session, stamp, run, busy, refresh, id, target }} />}
    {contract && idParam && id === null && <Notice error>Invalid project link. <a href={path(network, contract)}>Return to projects</a></Notice>}
  </main>;
}

function ProjectList({ contract, session, stamp, run, busy, refresh, requestedRole }) {
  const { network } = session;
  const explorer = networks[network].arcExplorer;
  const [create, setCreate] = useState(false);
  const [page, setPage] = useState(0);
  const [pickedRole, setPickedRole] = useState(Object.hasOwn(views, requestedRole) ? requestedRole : null);
  const { data, error } = useResource(`${contract}:${session.account}:${page}`, async () => {
    const [ids, total] = await readEscrow(network, contract, 'getProjectIds', [session.account, BigInt(page * pageSize), BigInt(pageSize)]);
    const projects = await Promise.all(ids.map(async (id) => ({ id, record: await readEscrow(network, contract, 'getProject', [id]) })));
    return { projects, total };
  }, stamp);
  const projects = data?.projects ?? [];
  const clientProjects = projects.filter(({ record: [project] }) => same(project.client, session.account));
  const freelancerProjects = projects.filter(({ record: [project] }) => same(project.freelancer, session.account));
  const role = pickedRole || (clientProjects.length && !freelancerProjects.length ? 'client' : 'freelancer');
  const view = views[role];
  const paged = (data?.total ?? 0n) > BigInt(pageSize);

  function changeRole(value) {
    setCreate(false);
    setPage(0);
    setPickedRole(value);
  }

  return <>
    <div className="app-heading"><div><h1>{view.title}<span>.</span></h1><p>{view.intro}</p></div>{role === 'freelancer' && <button className="button button-purple" onClick={() => setCreate(!create)}>{create ? 'Close form' : <><Plus size={20} /> New project</>}</button>}</div>
    <div className="dashboard-controls row between wrap"><div className="role-switch" role="group" aria-label="Dashboard view"><span className="role-selection" data-role={role} aria-hidden="true" /><button aria-pressed={role === 'freelancer'} onClick={() => changeRole('freelancer')}>Freelancer</button><button aria-pressed={role === 'client'} onClick={() => changeRole('client')}>Client</button></div><button className="button button-small" onClick={refresh}><RefreshCw size={16} /> Refresh projects</button></div>
    {create && <MilestoneForm newProject busy={busy} onSave={(fields) => run('Creating project', (announce) => writeEscrow(session, contract, 'createProject', fields, announce), (receipt) => {
      const [event] = parseEventLogs({ abi: escrowAbi, logs: receipt.logs, eventName: 'ProjectCreated' });
      setCreate(false);
      if (event) go(network, contract, event.args.projectId);
    })} />}
    {error && <Notice error>{error} <button className="button button-small" onClick={refresh}>Retry</button></Notice>}
    {!data && !error && <p role="status">Loading your projects…</p>}
    {data && <ProjectDashboard key={role} projects={role === 'client' ? clientProjects : freelancerProjects} role={role} paged={paged} projectLink={(id, index) => path(network, contract, id, index)} emptyAction={role === 'freelancer' && !create && <button className="button button-purple" onClick={() => setCreate(true)}><Plus size={18} /> Create a project</button>} />}
    {paged && <div className="row between pager"><button className="button button-small" disabled={!page} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page + 1}</span><button className="button button-small" disabled={BigInt((page + 1) * pageSize) >= data.total} onClick={() => setPage(page + 1)}>Next</button></div>}
    <div className="app-footer"><span><Layers3 size={16} /> Escrow {short(contract)}</span><a className="text-link" href={`${explorer}/address/${contract}`} target="_blank" rel="noreferrer">View on Arc <ArrowUpRight size={16} /></a></div>
  </>;
}

function MilestoneForm({ newProject, onSave, busy }) {
  const [error, setError] = useState('');
  function submit(event) {
    event.preventDefault();
    const values = new FormData(event.currentTarget);
    const details = ['title', 'scope'].map((key) => String(values.get(key)).trim());
    const project = String(values.get('project') ?? '').trim();
    const client = String(values.get('client') ?? '').trim();
    const price = String(values.get('amount')).trim();
    const deadline = Math.floor(new Date(String(values.get('due'))).getTime() / 1000);
    const bytes = (text) => new TextEncoder().encode(text).length;
    if (!details[0] || !details[1] || bytes(details[0]) > 96 || bytes(details[1]) > 500 || (newProject && (!project || bytes(project) > 96))) return setError('Enter a title and scope within the byte limits. Emoji and some letters can use multiple bytes.');
    if (!/^\d{1,12}(\.\d{1,6})?$/.test(price) || Number(price) <= 0) return setError('Enter a positive USDC amount with up to six decimal places.');
    if (!Number.isSafeInteger(deadline) || deadline <= Date.now() / 1000) return setError('Choose a due date in the future.');
    if (newProject && !isAddress(client)) return setError('Enter a valid Arc wallet address for the client.');
    setError('');
    onSave([...(newProject ? [getAddress(client), project] : []), ...details, parseUnits(price, 6), BigInt(deadline)]);
  }
  return <form className="panel milestone-form" onSubmit={submit}>
    <h2>{newProject ? 'Create a project' : 'Add a milestone'}</h2>
    <p>Project titles, scope and prices are visible on Arc. Share confidential material in the encrypted delivery.</p>
    {newProject && <div className="form-grid"><label>Project name<input name="project" required maxLength={96} placeholder="Brand identity" /></label><label>Client’s Arc wallet<input name="client" required autoCapitalize="off" spellCheck={false} placeholder="0x…" /></label></div>}
    <div className="form-grid"><label>Milestone name<input name="title" required maxLength={96} placeholder="First draft" /></label><label>Amount in USDC<input name="amount" required inputMode="decimal" placeholder="5.00" /></label></div>
    <label>Scope<textarea name="scope" rows={3} required maxLength={500} placeholder="What will the client receive?" /></label>
    <label>Due date and time (local)<input name="due" type="datetime-local" required /></label>
    {error && <Notice error>{error}</Notice>}
    <button className="button button-purple" disabled={!!busy}>{newProject ? 'Create project' : 'Add milestone'} <ArrowUpRight size={17} /></button>
  </form>;
}

function ProjectDetail({ uploading, setUploading, contract, session, id, stamp, run, busy, refresh, target }) {
  const { network } = session;
  const [adding, setAdding] = useState(false);
  const [linking, setLinking] = useState(false);
  const { data, error } = useResource(`${contract}:${id}`, () => readEscrow(network, contract, 'getProject', [id]), stamp);
  const [project, items] = data || [];
  const client = same(project?.client, session.account);
  const freelancer = same(project?.freelancer, session.account);
  const allowed = client || freelancer;
  const act = (label, name, args, success) => run(label, (announce) => writeEscrow(session, contract, name, [id, ...args], announce), success);
  useEffect(() => {
    if (!allowed || !/^\d{1,2}$/.test(target ?? '')) return;
    const card = document.getElementById(`milestone-${target}`);
    card?.focus({ preventScroll: true });
    card?.scrollIntoView({ block: 'start' });
  }, [allowed, id, target]);

  return <>
    <a className="text-link back" href={path(network, contract, undefined, undefined, allowed ? client ? 'client' : 'freelancer' : null)}><ArrowLeft size={17} /> Back to dashboard</a>
    {error && <Notice error>{error} <button className="button button-small" onClick={refresh}>Retry</button></Notice>}
    {!project && !error && <p role="status">Loading project…</p>}
    {project && !allowed && <Notice error>This project belongs to different wallets. Connect the Arc wallet listed in your agreement.</Notice>}
    {project && allowed && <>
      <div className="app-heading"><div><span className="section-label">{client ? 'CLIENT WORKSPACE' : 'FREELANCER WORKSPACE'}</span><h1>{project.title}</h1><p title={client ? project.freelancer : project.client}>{client ? 'Freelancer' : 'Client'} · {short(client ? project.freelancer : project.client)}</p></div><div className="row wrap"><Invite network={network} contract={contract} id={id} />{freelancer && <button className="button button-purple button-small" onClick={() => setAdding(!adding)}>{adding ? 'Close form' : <><Plus size={17} /> Add milestone</>}</button>}</div></div>
      {project.clientSui === zeroHash && <Notice><LockKeyhole size={17} /> {client ? 'Link your Sui Mainnet address for the Morse record. The freelancer will send each delivery key privately.' : 'The client needs to link a Sui wallet before you can deliver work.'} {client && <button className="button button-small" onClick={() => setLinking(!linking)}>{linking ? 'Close' : 'Link Sui wallet'}</button>}</Notice>}
      {client && linking && project.clientSui === zeroHash && <Suspense fallback={<p role="status">Loading Sui tools…</p>}><Storage mode="link" busy={!!busy} onLink={(address) => act('Linking Sui wallet', 'setRecipient', [address], () => setLinking(false))} /></Suspense>}
      {adding && <MilestoneForm busy={busy} onSave={(fields) => act('Adding milestone', 'addMilestone', fields, () => setAdding(false))} />}
      <section className="milestone-list" aria-label="Project milestones">{items.map((item, index) => <MilestoneCard key={index} busy={busy || uploading} {...{ item, index, project, client, freelancer, act, run, session, contract, id, stamp, setUploading }} />)}</section>
    </>}
  </>;
}

function downloadReceipt({ network, project, item, contract, id, index, records }) {
  const { arcExplorer: explorer, arcId } = networks[network];
  const transfers = [records.fund, records.settled].filter(Boolean).map(({ eventName, transactionHash, blockNumber, args }) => ({
    event: eventName,
    amountUsdc: formatUnits(args.amount, 6),
    sender: eventName === 'Funded' ? project.client : contract,
    recipient: eventName === 'Funded' ? contract : eventName === 'Paid' ? project.freelancer : project.client,
    block: blockNumber.toString(),
    transactionHash,
    explorerUrl: `${explorer}/tx/${transactionHash}`,
  }));
  const receipt = { project: project.title, milestone: item.title, projectId: id.toString(), milestoneIndex: index, chainId: arcId, asset: 'USDC', tokenAddress: usdc, escrowAddress: contract, transfers };
  const url = URL.createObjectURL(new Blob([JSON.stringify(receipt, null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `milestone-${id}-${index + 1}-receipt.json`;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function MilestoneCard({ setUploading, item, index, project, client, freelancer, act, run, busy, session, contract, id, stamp }) {
  const { network } = session;
  const arc = arcFor(network);
  const explorer = networks[network].arcExplorer;
  const ix = BigInt(index);
  const { status, fundedBlock, settledBlock } = item;
  const now = Date.now() / 1000;
  const expired = now >= Number(item.due);
  const reviewEnded = now >= Number(item.reviewEnds);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [revisionOpen, setRevisionOpen] = useState(false);
  const [version, setVersion] = useState(null);
  const [formError, setFormError] = useState('');
  const draftKey = `milestone:delivery:${network === 'mainnet' ? 'mainnet:' : ''}${contract}:${id}:${index}:${session.account.toLowerCase()}`;
  const [draft, setDraft] = useState(() => { try { return JSON.parse(localStorage.getItem(draftKey)); } catch { return null; } });
  const resource = useResource(status >= 2 ? `${id}:${index}:${status}` : '', () => readEscrow(network, contract, 'getDeliveries', [id, ix]), stamp);
  const receipts = useResource(fundedBlock ? `${fundedBlock}:${settledBlock}:${id}:${index}` : '', async () => {
    const receipt = async (block, eventName) => {
      const [event] = await arc.getContractEvents({ address: contract, abi: escrowAbi, eventName, args: { projectId: id, milestoneId: ix }, fromBlock: block, toBlock: block, strict: true });
      return event;
    };
    const [fund, settled] = await Promise.all([receipt(fundedBlock, 'Funded'), settledBlock ? receipt(settledBlock, status === 4 ? 'Paid' : 'Refunded') : null]);
    return { fund, settled };
  }, stamp);

  function post(delivery) {
    const { fileId, blobId, sealPrefix, sealNonce } = delivery;
    return run('Verifying delivery and posting to Arc', async announce => {
      if (sealPrefix === deliveryFormat) {
        const { readCiphertext } = await import('./morse-record');
        let bytes;
        try {
          bytes = await readCiphertext(delivery, AbortSignal.timeout(90000));
        } catch (cause) {
          throw new Error('Could not verify the stored file yet. Retry the saved delivery without uploading again. ' + message(cause));
        }
        if (await ciphertextDigest(bytes) !== delivery.digest) {
          throw new Error('The Walrus download differs from the encrypted upload. Nothing was submitted to Arc.');
        }
      }
      return writeEscrow(session, contract, 'submitDelivery', [id, ix, fileId, blobId, sealPrefix, sealNonce], announce);
    }, () => {
      localStorage.removeItem(draftKey);
      setDraft(null);
      setUploadOpen(false);
    });
  }
  function stored(delivery) {
    setDraft(delivery);
    try { localStorage.setItem(draftKey, JSON.stringify(delivery)); }
    catch { /* Keep the retry in memory if browser storage is full. */ }
    return post(delivery);
  }
  const canSubmit = freelancer && [1, 3].includes(status) && !expired && project.clientSui !== zeroHash;
  const context = [networks[network].arcId, contract.toLowerCase(), id, index, project.clientSui.toLowerCase()].join(':');
  const activeVersion = version !== null ? resource.data?.[version] : null;
  return <article className="panel milestone-card" id={`milestone-${index}`} tabIndex={-1} aria-label={item.title}>
    <div className="row between wrap"><Status state={status} /><strong className="amount">{dollars(item.amount)} <small>USDC</small></strong></div>
    <h2>{item.title}</h2><p className="scope">{item.scope}</p>
    <div className="row wrap dates"><DueDate due={item.due} title={item.title} project={project.title} href={path(network, contract, id, index)} />{status === 2 && <span><FileCheck2 size={16} /> Review ends {dateText(item.reviewEnds)}</span>}</div>
    {item.feedback && <div className="feedback"><strong>Client requested a revision</strong><p>{item.feedback}</p></div>}
    {resource.error && <Notice error>{resource.error}</Notice>}
    {!!resource.data?.length && <section className="deliveries" aria-label="Delivery history"><h3>Delivery history</h3>{resource.data.map((delivery, position) => <div className="delivery-row row between wrap" key={delivery.fileId}><span><LockKeyhole size={16} /> Version {position + 1} · {networks[recordNetwork(delivery, network)].suiLabel} · {dateText(delivery.submittedAt)}</span><button className="button button-small" onClick={() => setVersion(version === position ? null : position)}>{version === position ? 'Close' : 'Open delivery'} <ArrowRight size={15} /></button></div>)}
      {activeVersion && <Suspense fallback={<p role="status">Loading Morse…</p>}><Storage key={activeVersion.fileId} arcNetwork={network} mode="download" context={context} delivery={activeVersion} /></Suspense>}</section>}
    {receipts.error && <p className="inline-hint">Payment links could not load. <a href={`${explorer}/address/${contract}`} target="_blank" rel="noreferrer">Open the escrow on Arc</a>.</p>}
    {(receipts.data?.fund || receipts.data?.settled) && <div className="row wrap receipt-links">
      {receipts.data.fund && <a className="text-link" href={`${explorer}/tx/${receipts.data.fund.transactionHash}`} target="_blank" rel="noreferrer">Funding receipt <ArrowUpRight size={15} /></a>}
      {receipts.data.settled && <a className="text-link" href={`${explorer}/tx/${receipts.data.settled.transactionHash}`} target="_blank" rel="noreferrer">{status === 4 ? 'Payout' : 'Refund'} receipt <ArrowUpRight size={15} /></a>}
      <button className="button button-small" onClick={() => downloadReceipt({ network, project, item, contract, id, index, records: receipts.data })}><Download size={16} /> Download receipt</button>
    </div>}
    <div className="row wrap milestone-actions">
      {client && status === 0 && !expired && <button className="button button-purple" disabled={!!busy} onClick={() => run('Funding milestone', (announce) => fundEscrow(session, contract, id, ix, item.amount, announce))}><CircleDollarSign size={18} /> Fund {dollars(item.amount)}</button>}
      {status === 0 && expired && <p className="inline-hint">The funding deadline passed. Add a new milestone to continue.</p>}
      {canSubmit && !draft && <button className="button button-purple" disabled={!!busy} onClick={() => setUploadOpen(!uploadOpen)}>{uploadOpen ? 'Close upload' : 'Submit a delivery'} <ArrowUpRight size={17} /></button>}
      {canSubmit && draft && <><button className="button button-purple" disabled={!!busy} onClick={() => post(draft)}>Post stored delivery to Arc <ArrowUpRight size={17} /></button>
        <a className="text-link" href={networks[recordNetwork(draft, network)].suiExplorer + '/object/' + draft.fileId} target="_blank" rel="noreferrer">Stored Morse record <ArrowUpRight size={16} /></a></>}
      {status === 2 && client && <button className="button button-purple" disabled={!!busy} onClick={() => act('Releasing USDC', 'release', [ix])}>Approve &amp; pay {dollars(item.amount)} <ArrowUpRight size={17} /></button>}
      {status === 2 && client && !item.revisionUsed && !reviewEnded && <button className="button" disabled={!!busy} onClick={() => setRevisionOpen(!revisionOpen)}>{revisionOpen ? 'Close revision form' : 'Request revision'}</button>}
      {status === 2 && freelancer && reviewEnded && <button className="button button-purple" disabled={!!busy} onClick={() => act('Claiming payout', 'release', [ix])}>Claim payout <ArrowUpRight size={17} /></button>}
      {client && [1, 3].includes(status) && expired && <button className="button" disabled={!!busy} onClick={() => act('Refunding USDC', 'refund', [ix])}>Claim refund <ArrowUpRight size={17} /></button>}
    </div>
    {canSubmit && uploadOpen && !draft && <Suspense fallback={<p role="status">Loading Morse…</p>}><Storage onUploadBusy={setUploading} mode="upload" context={context} recipient={project.clientSui} onUpload={stored} busy={!!busy} /></Suspense>}
    {revisionOpen && status === 2 && !item.revisionUsed && !reviewEnded && <form className="revision-form" onSubmit={(event) => {
      event.preventDefault();
      const note = String(new FormData(event.currentTarget).get('note')).trim();
      if (!note || new TextEncoder().encode(note).length > 500) { setFormError('Enter nonempty feedback of up to 500 bytes.'); return; }
      setFormError('');
      act('Sending revision request', 'requestRevision', [ix, note], () => setRevisionOpen(false));
    }}><label>What should change?<textarea required maxLength={500} name="note" rows={3} /></label><p className="inline-hint">This note will be public. The freelancer has at least three days to redeliver.</p>{formError && <Notice error>{formError}</Notice>}<button className="button button-purple" disabled={!!busy}>Send revision request <ArrowRight size={17} /></button></form>}
  </article>;
}
