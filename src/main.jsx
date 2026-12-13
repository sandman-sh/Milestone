import React, { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowDown, ArrowDownRight, ArrowRight, ArrowUpRight, Check, ChevronDown, CircleDollarSign, FileCheck2, Layers3, LockKeyhole, Menu, Plus, Sparkles, Wallet, X } from 'lucide-react';
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/dm-sans';
import './styles.css';
import './home.css';
import { connectArc, message, short, switchArc } from './wallet';
import { arcNetworkForRoute, networks, workspacePath } from './networks';
import { DeliveryFeature, NetworkStatus, RoleGuide } from './home-sections';

const Workspace = lazy(() => import('./workspace'));
const remembered = 'milestone:wallet';
const readRoute = () => window.location.hash.startsWith('#/app') ? window.location.hash.slice(1) : '';

function Brand() {
  return <a className="brand" href="#top"><img className="brand-mark" src="/milestone.svg" width="36" height="36" alt="" />Milestone<span className="brand-period">.</span></a>;
}

function Home({ enter, account }) {
  const [menu, setMenu] = useState(false);
  return <div className="landing" id="top">
    <header className="site-header outer">
      <Brand />
      <button className="icon-button menu-toggle" aria-expanded={menu} aria-label={menu ? 'Close menu' : 'Open menu'} onClick={() => setMenu(!menu)}>{menu ? <X size={23} /> : <Menu size={23} />}</button>
      <nav className={menu ? 'site-nav expanded' : 'site-nav'} aria-label="Site navigation">
        <a href="#how-it-works" onClick={() => setMenu(false)}>How it works</a>
        <a href="#product" onClick={() => setMenu(false)}>Features</a>
        <a href="#faq" onClick={() => setMenu(false)}>FAQ</a>
      </nav>
      <button className="button nav-cta" onClick={enter}><Wallet size={17} />{account ? 'Open workspace' : 'Connect wallet'}<ArrowUpRight size={16} /></button>
    </header>
    <main className="outer" id="main">
      <section className="hero" aria-labelledby="hero-title">
        <div className="hero-copy">
          <span className="eyebrow"><span className="status-dot" /> THE FREELANCE WORKSPACE</span>
          <h1 id="hero-title">Good work.<br /><span>Gets paid.</span></h1>
          <p>Agree on the work, deliver it privately, and get paid in USDC. All in one shared workspace.</p>
          <div className="hero-actions"><button className="button button-purple" onClick={enter}>Open workspace <ArrowUpRight size={22} /></button><a className="text-link" href="#how-it-works">See how it works <ArrowDown size={17} /></a></div>
        </div>
        <div className="hero-art">
          <span className="art-corner" aria-hidden="true"><ArrowDownRight size={30} /></span>
          <Sparkles className="hero-spark" size={30} aria-hidden="true" />
          <img src="/milestone-runner.webp" alt="An illustrated invoice racing with a purple coin marked with a check" width="1100" height="822" fetchPriority="high" />
          <span className="art-note"><Check size={19} strokeWidth={3} /> USDC ESCROW</span>
        </div>
        <div className="hero-band" aria-label="Milestone features">
          <span><CircleDollarSign size={19} /> USDC on Arc</span><span><LockKeyhole size={19} /> Morse on Sui Mainnet</span><span><FileCheck2 size={19} /> A record of every delivery</span>
        </div>
      </section>
      <section className="workflow" id="how-it-works">
        <div className="section-intro"><span className="section-label">HOW IT WORKS</span><h2>From brief to payout.</h2></div>
        <div className="steps">
          <article><div className="step-icon"><Layers3 /></div><h3>Agree on the work</h3><p>Set the scope, price, and due date for each milestone. Your client funds the work before you start.</p></article>
          <article><div className="step-icon"><LockKeyhole /></div><h3>Deliver in private</h3><p>Upload through Morse and send the key in encrypted project chat. The client can review the file or request a revision.</p></article>
          <article><div className="step-icon"><CircleDollarSign /></div><h3>Get paid in USDC</h3><p>When the client approves, the escrow pays your Arc wallet. Both parties can view the transaction.</p></article>
        </div>
      </section>
      <RoleGuide enter={enter} />
      <DeliveryFeature />
      <NetworkStatus />
      <section className="faq" id="faq">
        <div className="section-intro"><span className="section-label">FAQ</span><h2>Before you start.</h2></div>
        <div className="faq-items">
          <details><summary>What wallets do I need?<ChevronDown size={19} /></summary><p>Use an EVM wallet for Arc payments. Arc Mainnet is the default and uses real USDC. You can switch to Arc Testnet for test payments. Link a Sui Mainnet wallet for Morse. Uploaders pay real SUI and WAL on either Arc network.</p></details>
          <details><summary>Who can open my files?<ChevronDown size={19} /></summary><p>Anyone with the delivery key and file can decrypt it. When both wallets are online, use Send delivery key in Project chat. Keep a backup for each version. Never put a key in public project details or review notes. Lost keys cannot be recovered.</p></details>
          <details><summary>What happens if a deadline passes?<ChevronDown size={19} /></summary><p>If no delivery is in review when the due date passes, the client can claim a refund. If a delivery sits in review for three days, the freelancer can claim the payout. The client can request one revision before the review period ends.</p></details>
          <details><summary>How long are deliveries stored?<ChevronDown size={19} /></summary><p>Milestone requests four epochs on Walrus Mainnet, about eight weeks. Download and retain any deliverable you need to keep.</p></details>
        </div>
      </section>
      <section className="start-strip" aria-labelledby="start-title"><div><h2 id="start-title">Set up your first milestone.</h2><p>Connect your Arc wallet to create a project or accept a client invite.</p></div><button className="button" onClick={enter}><Plus size={20} /> Open workspace <ArrowUpRight size={18} /></button></section>
    </main>
    <footer className="outer site-footer"><Brand /><span>Built for the Arc + Walrus Challenge</span><a className="text-link" href="#top">Back to top <ArrowUpRight size={16} /></a></footer>
  </div>;
}

function WalletDialog({ candidates, connect, close, pending, error, networkLabel }) {
  const ref = useRef(null);
  useEffect(() => { const dialog = ref.current; dialog.showModal(); return () => dialog.close(); }, []);
  return <dialog className="modal" ref={ref} onCancel={(event) => { event.preventDefault(); if (!pending) close(); }} onClick={(event) => { if (event.target === event.currentTarget && !pending) close(); }} aria-labelledby="wallet-title">
    <div className="dialog-content">
      <button className="icon-button dialog-close" aria-label="Close" disabled={pending} onClick={close}><X size={22} /></button>
      <span className="step-icon"><Wallet size={25} /></span><h2 id="wallet-title">Connect your wallet</h2>
      <p>Choose an EVM wallet to open your workspace on {networkLabel}.</p>
      {error && <p className="notice error" role="alert">{error}</p>}
      {candidates.map((wallet) => <button className="button wallet-option" key={wallet.id} disabled={pending} onClick={() => connect(wallet)}>{wallet.name}<ArrowRight size={18} /></button>)}
      {!candidates.length && <div className="wallet-help"><p>Open this page in a wallet browser or install a browser wallet.</p><a className="button button-purple" href="https://metamask.io/download/" target="_blank" rel="noreferrer">Get MetaMask <ArrowUpRight size={18} /></a></div>}
      {pending && <p className="inline-hint" role="status">Continue in your wallet to connect and switch networks.</p>}
    </div>
  </dialog>;
}

function App() {
  const [route, setRoute] = useState(readRoute);
  const [wallets, setWallets] = useState([]);
  const [session, setSession] = useState(null);
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [switching, setSwitching] = useState(false);
  const [switchError, setSwitchError] = useState('');
  const [transactionBusy, setTransactionBusy] = useState(false);
  const network = arcNetworkForRoute(route);
  const config = networks[network];
  const otherNetwork = network === 'testnet' ? 'mainnet' : 'testnet';
  const chainMatches = session?.chainId === config.arcId;

  useEffect(() => {
    const update = () => setRoute(readRoute());
    const announce = ({ detail }) => {
      if (!detail?.info?.rdns || !detail.provider?.request) return;
      setWallets((items) => items.some((item) => item.id === detail.info.rdns) ? items : [...items, { id: detail.info.rdns, name: detail.info.name, provider: detail.provider }]);
    };
    window.addEventListener('hashchange', update);
    window.addEventListener('eip6963:announceProvider', announce);
    window.dispatchEvent(new Event('eip6963:requestProvider'));
    const fallback = window.setTimeout(() => {
      if (window.ethereum?.request) setWallets((items) => items.length ? items : [{ id: 'injected', name: 'Browser wallet', provider: window.ethereum }]);
    }, 350);
    return () => { clearTimeout(fallback); window.removeEventListener('hashchange', update); window.removeEventListener('eip6963:announceProvider', announce); };
  }, []);

  useEffect(() => {
    if (session || pending) return;
    const wallet = wallets.find((item) => item.id === localStorage.getItem(remembered));
    if (!wallet) return;
    let current = true;
    Promise.all([wallet.provider.request({ method: 'eth_accounts' }), wallet.provider.request({ method: 'eth_chainId' })]).then(([[account], chainId]) => {
      if (current && account) setSession({ ...wallet, account, chainId: Number(chainId) });
    }).catch(() => {});
    return () => { current = false; };
  }, [wallets, session, pending]);

  const disconnect = useCallback(() => {
    localStorage.removeItem(remembered);
    setSession(null);
    setSwitchError('');
  }, []);

  const provider = session?.provider;
  useEffect(() => {
    if (!provider?.on) return;
    const accounts = ([account]) => {
      if (!account) disconnect();
      else setSession((previous) => previous ? { ...previous, account } : null);
    };
    const chain = (id) => setSession((previous) => previous ? { ...previous, chainId: Number(id) } : null);
    provider.on('accountsChanged', accounts);
    provider.on('chainChanged', chain);
    provider.on('disconnect', disconnect);
    return () => { provider.removeListener?.('accountsChanged', accounts); provider.removeListener?.('chainChanged', chain); provider.removeListener?.('disconnect', disconnect); };
  }, [provider, disconnect]);

  function enter(role) {
    if (!route) {
      window.location.hash = typeof role === 'string' ? `/app?view=${role}` : '/app';
      if (session && !chainMatches) void changeNetwork(network, false);
    }
    if (!session) { setError(''); setOpen(true); }
  }
  async function connect(wallet) {
    setPending(true);
    setError('');
    try {
      const account = await connectArc(wallet.provider, network);
      localStorage.setItem(remembered, wallet.id);
      setSession({ ...wallet, account, chainId: config.arcId });
      setOpen(false);
    } catch (cause) { setError(message(cause)); }
    finally { setPending(false); }
  }

  async function changeNetwork(next, navigate) {
    if (!session || switching || transactionBusy) return;
    setSwitching(true);
    setSwitchError('');
    try {
      await switchArc(session.provider, next);
      setSession((current) => current ? { ...current, chainId: networks[next].arcId } : null);
      if (navigate) window.location.hash = workspacePath(next);
    } catch (cause) { setSwitchError(message(cause)); }
    finally { setSwitching(false); }
  }

  return <>
    {route ? <div className="app-shell">
      <header className="app-header"><Brand /><div className="header-wallet"><span className={`network network-${network}`}><span className="status-dot" /> {config.arcLabel}</span>{session ? <><button className="button button-small" disabled={switching || transactionBusy} onClick={() => changeNetwork(otherNetwork, true)}>{switching ? 'Switching…' : `Switch to Arc ${otherNetwork === 'mainnet' ? 'Mainnet' : 'Testnet'}`}</button><span className="wallet-address" title={session.account}>{short(session.account)}</span><button className="button button-small" disabled={switching || transactionBusy} onClick={disconnect}>Disconnect</button></> : <button className="button button-purple button-small" onClick={enter}>Connect wallet <ArrowUpRight size={16} /></button>}</div></header>
      {switchError && <div className="app-content network-message"><p className="notice error" role="alert">{switchError}</p></div>}
      {session ? chainMatches ? <Suspense fallback={<div className="app-content"><p role="status">Loading workspace…</p></div>}><Workspace key={`${network}:${session.account.toLowerCase()}`} route={route} session={{ ...session, network }} onBusyChange={setTransactionBusy} /></Suspense> : <main className="app-content"><section className="empty panel login-panel"><span className="step-icon"><Wallet /></span><h1>Switch your wallet</h1><p>This workspace uses {config.arcLabel}. {network === 'mainnet' ? 'Mainnet transactions use real USDC.' : 'Testnet transactions use test USDC.'}</p><button className="button button-purple" disabled={switching} onClick={() => changeNetwork(network, false)}>Use {config.arcLabel} <ArrowUpRight size={20} /></button></section></main> : <main className="app-content"><section className="empty panel login-panel"><span className="step-icon"><Wallet /></span><h1>Your workspace</h1><p>Connect the Arc wallet you use to send or receive project payments.</p><button className="button button-purple" onClick={enter}>Connect wallet <ArrowUpRight size={20} /></button></section></main>}
    </div> : <Home enter={enter} account={session?.account} />}
    {open && !session && <WalletDialog candidates={wallets} close={() => setOpen(false)} connect={connect} pending={pending} error={error} networkLabel={config.arcLabel} />}
  </>;
}

createRoot(document.getElementById('root')).render(<App />);
