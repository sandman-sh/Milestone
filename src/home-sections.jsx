import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, ArrowUpRight, Check, CircleDollarSign, FileCheck2, FileStack, Fingerprint, Layers3, LockKeyhole, Radio, RefreshCw, Search, ShieldCheck, Wallet } from 'lucide-react';
import { deliveryNetwork } from './delivery';
import { networks, defaultArcNetwork, checkArc, checkWalrus } from './networks';

const guides = {
  freelancer: {
    heading: 'Start once the work is funded.',
    description: 'Set the price and due date, send the client an invite, and see when USDC is in escrow. Every delivery stays attached to the milestone it belongs to.',
    steps: [[Layers3, 'Set the scope', 'Create a milestone and share the project invite.'], [LockKeyhole, 'Submit the work', 'Upload an encrypted file through Morse.'], [Wallet, 'Receive USDC', 'Get paid into the same Arc wallet.']],
  },
  client: {
    heading: 'Review the exact file you’re paying for.',
    description: 'Fund work in stages, review the current delivery, and release payment from the project. You can request one revision during the review period.',
    steps: [[CircleDollarSign, 'Fund a milestone', 'Move the agreed amount into Arc escrow.'], [FileCheck2, 'Review the delivery', 'Open the file with the freelancer’s delivery key.'], [Check, 'Approve and pay', 'Send the freelancer USDC and open the receipt.']],
  },
};

export function RoleGuide({ enter }) {
  const [role, setRole] = useState('freelancer');
  const guide = guides[role];
  return <section className="role-guide" aria-labelledby="role-title">
    <div className="role-copy">
      <div className="role-heading"><span className="section-label">YOUR ROLE</span><h2 id="role-title">One project.<br />Two ways in.</h2></div>
      <div className="role-switch" role="group" aria-label="Choose a workflow">
        <span className="role-selection" data-role={role} aria-hidden="true" />
        <button aria-pressed={role === 'freelancer'} onClick={() => setRole('freelancer')}>Freelancer</button>
        <button aria-pressed={role === 'client'} onClick={() => setRole('client')}>Client</button>
      </div>
      <div id="role-description" className="role-description" aria-live="polite"><h3>{guide.heading}</h3><p>{guide.description}</p></div>
      <button className="button button-purple" onClick={() => enter(role)}>Open workspace <ArrowUpRight size={18} /></button>
    </div>
    <ol className="role-visual" aria-label={`${role} workflow`}>
      {guide.steps.map(([Icon, title, text], index) => <li key={index}>
        <span className="role-icon"><Icon size={25} strokeWidth={2.2} /></span><div><h3>{title}</h3><p>{text}</p></div><ArrowRight className="role-arrow" size={19} aria-hidden="true" />
      </li>)}
    </ol>
  </section>;
}

const features = [
  [LockKeyhole, 'Private delivery', 'Your browser encrypts the file before Morse stores it on Walrus Mainnet. Send the key in project chat.'],
  [FileStack, 'Delivery history', 'Open the original delivery or the revised version from the same milestone.'],
  [Fingerprint, 'Verifiable payment', 'Open a confirmed Arc transaction or download the payment receipt for your records.'],
];

export function DeliveryFeature() {
  return <section className="product-section" id="product" aria-labelledby="product-title">
    <div className="section-intro"><span className="section-label">PROJECT RECORDS</span><h2 id="product-title">The handoff, in one place.</h2></div>
    <div className="delivery-feature">
      <div className="delivery-art"><span className="delivery-art-icon" aria-hidden="true"><ShieldCheck size={29} /></span><img src="/milestone-vault.webp" width="786" height="860" alt="An illustrated purple folder holding a closed padlock" loading="lazy" /></div>
      <div className="feature-list">{features.map(([Icon, title, text]) => <article className="feature-row" key={title}><span className="step-icon"><Icon size={22} /></span><div><h3>{title}</h3><p>{text}</p></div></article>)}</div>
    </div>
    <DeliveryLookup />
  </section>;
}

function DeliveryLookup() {
  const [network, setNetwork] = useState(deliveryNetwork);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const request = useRef(null);
  useEffect(() => () => request.current?.abort(), []);

  async function lookup(event) {
    event.preventDefault();
    if (request.current) return;
    const id = String(new FormData(event.currentTarget).get('record')).trim().toLowerCase();
    setError('');
    setResult(null);
    if (!/^0x[\da-f]{64}$/.test(id)) { setError('Enter the full Sui object ID, starting with 0x.'); return; }
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    try {
      const { readMorseRecord } = await import('./morse-record');
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12000)]);
      const record = await readMorseRecord(id, signal, network);
      if (!controller.signal.aborted) setResult({ id, ...record });
    } catch {
      if (!controller.signal.aborted) setError('Could not read that Morse record. Check the object ID and try again.');
    } finally {
      if (!controller.signal.aborted) setLoading(false);
      request.current = null;
    }
  }

  return <details className="delivery-lookup">
    <summary><Search size={18} /> Look up a Morse delivery <ArrowRight size={17} /></summary>
    <form onSubmit={lookup}>
      <div className="row between wrap"><label htmlFor="morse-object">Morse file ID</label>
        <div className="row wrap" role="group" aria-label="Morse network">{['mainnet', 'testnet'].map(net => <button key={net} className={'button button-small' + (net === network ? ' button-purple' : '')} type="button" disabled={loading} aria-pressed={net === network} onClick={() => { setNetwork(net); setError(''); setResult(null); }}>{networks[net].suiLabel}</button>)}</div></div>
      <p className="inline-hint">Read public metadata on {networks[network].suiLabel}. Use Testnet for older records.</p>
      <div className="lookup-input"><input id="morse-object" name="record" placeholder="0x…" autoCapitalize="off" spellCheck={false} autoComplete="off" maxLength={70} required /><button className="button button-purple" disabled={loading}>{loading ? 'Looking up…' : 'Look up file'}</button></div>
      {error && <p className="notice error" role="alert">{error}</p>}
      {result && <div className="lookup-result" role="status"><strong>{result.name}</strong><span>{result.protection}</span><code title="Walrus blob ID">{result.blobId}</code><a className="text-link" href={`${networks[result.network].suiExplorer}/object/${result.id}`} target="_blank" rel="noreferrer">Open Sui record <ArrowUpRight size={15} /></a></div>}
    </form>
  </details>;
}

const services = [
  { name: networks[defaultArcNetwork].arcLabel, icon: CircleDollarSign, check: checkArc, summary: (block) => `Block ${block.toLocaleString('en-US')}`, url: networks[defaultArcNetwork].arcExplorer, link: 'Arc Explorer' },
  { name: 'Morse · Sui Mainnet', icon: FileStack, check: async signal => (await import('./morse-record')).checkMorse(signal), summary: () => 'Registry verified', url: 'https://morsecms.xyz/', link: 'Morse' },
  { name: 'Walrus Mainnet', icon: LockKeyhole, check: checkWalrus, summary: () => 'Upload relay reachable', url: 'https://docs.wal.app/docs/getting-started', link: 'Storage guide' },
];

export function NetworkStatus() {
  const section = useRef(null);
  const [requested, setRequested] = useState(0);
  const [results, setResults] = useState([]);
  const [checked, setChecked] = useState(0);

  useEffect(() => {
    if (!('IntersectionObserver' in window)) { setRequested(1); return; }
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      setRequested(1);
      observer.disconnect();
    }, { rootMargin: '160px' });
    observer.observe(section.current);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!requested) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(8500)]);
    Promise.allSettled(services.map(({ check }) => check(signal))).then((responses) => {
      if (controller.signal.aborted) return;
      setResults(responses);
      setChecked(requested);
    });
    return () => controller.abort();
  }, [requested]);

  const checking = requested !== checked;
  return <section className="network-section" ref={section} id="networks" aria-labelledby="network-title">
    <div className="network-intro"><div><span className="section-label"><Radio size={15} /> NETWORK CHECK</span><h2 id="network-title">Check the networks.</h2><p>See if your browser can reach the services Milestone uses.</p></div><button className="button button-small" disabled={checking} onClick={() => setRequested((value) => value + 1)}><RefreshCw size={16} /> {checking ? 'Checking…' : 'Refresh status'}</button></div>
    <div className="network-cards" aria-live="polite" aria-busy={checking}>{services.map(({ name, icon: Icon, summary, url, link }, index) => {
      const result = results[index];
      const online = result?.status === 'fulfilled';
      return <article key={name} className="service-card"><span className="step-icon"><Icon size={22} /></span><div><h3>{name}</h3><p><span className="service-dot" data-state={checking || !result ? 'waiting' : online ? 'online' : 'unavailable'} />{checking ? 'Checking connection…' : online ? summary(result.value) : result ? 'Could not reach from this browser' : 'Waiting for check'}</p></div><a className="text-link" href={url} target="_blank" rel="noreferrer">{link} <ArrowUpRight size={15} /></a></article>;
    })}</div>
  </section>;
}
