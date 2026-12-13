import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownToLine, ArrowUpRight, Check, CheckCheck, ChevronLeft, CircleAlert, Download, FileKey2, KeyRound, LockKeyhole, LogOut, MessageCircle, MessagesSquare, Minus, MoreHorizontal, Send, ShieldCheck, Trash2, X } from 'lucide-react';
import { short, message } from '../wallet';
import { networks } from '../networks';
import { decryptDelivery, deliveryFormat, saveFile } from '../delivery';
import { projectRoom } from './crypto';
import { useChat } from './use-chat';
import './chat.css';

const Context = createContext(null);
const clock = time => new Date(time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
const states = { idle: 'Private chat', signing: 'Check your wallet', connecting: 'Connecting…', verifying: 'Checking wallet…',
  waiting: 'Waiting for peer', online: 'Online', error: 'Disconnected' };

async function unlock(entry, code, signal) {
  const { readCiphertext } = await import('../morse-record');
  const timeout = AbortSignal.timeout(90000);
  const data = await readCiphertext(entry.delivery, signal ? AbortSignal.any([timeout, signal]) : timeout);
  return decryptDelivery(data, code, entry.context, entry.delivery);
}

export function ProjectChat({ session, project, contract, id, children }) {
  const room = projectRoom({ origin: location.origin, chainId: networks[session.network].arcId,
    contract, id, client: project.client, freelancer: project.freelancer, account: session.account });
  const keys = useRef(new Map());
  const draft = useRef('');
  const launcher = useRef(null);
  const [files, setFiles] = useState({});
  const [selected, setSelected] = useState('');
  const [view, setView] = useState('messages');
  const chat = useChat(room, session.provider, keys, view === 'messages');
  const [error, setError] = useState('');
  const [working, setWorking] = useState(false);
  const verification = useRef(null);
  useEffect(() => () => verification.current?.abort(), []);
  const counterpart = room.role ? 'Client' : 'Freelancer';
  const register = useCallback((index, versions) => {
    setFiles(old => ({ ...old, [index]: versions }));
  }, []);
  const entries = useMemo(() => Object.values(files).flat().reverse(), [files]);
  function showCard(fileId) {
    setSelected(fileId);
    setView('keys');
    setError('');
    chat.setOpen(true);
  }
  async function share(entry, backup) {
    if (!room.role || !chat.online || working) return;
    setWorking(true);
    setError('');
    const fileId = entry.delivery.fileId;
    try {
      let code = keys.current.get(fileId);
      if (backup) {
        const controller = new AbortController();
        verification.current = controller;
        if (backup.size > 128) throw new Error('Choose the small .milestone-key.txt file.');
        code = (await backup.text()).trim();
        if (!/^ms1-[0-9a-f]{64}$/.test(code)) throw new Error('That is not a Milestone delivery key.');
        // Never forward a backup until it opens this exact on-chain file.
        await unlock(entry, code, controller.signal);
        if (controller.signal.aborted) return;
        keys.current.set(fileId, code);
        return;
      }
      if (!code) throw new Error('Choose this version’s saved delivery key first.');
      chat.send({ type: 'key', fileId, code });
      setSelected('');
      setView('messages');
    } catch (cause) { if (!verification.current?.signal.aborted) setError(message(cause)); }
    finally { verification.current = null; setWorking(false); }
  }
  const selectedEntry = entries.find(e => e.delivery.fileId === selected);
  return <Context.Provider value={{ chat, register, keys, showCard }}>
    {children}
    <button ref={launcher} type="button" className="button button-purple chat-float" hidden={chat.open}
      aria-expanded={chat.open} onClick={() => chat.setOpen(true)}>
      <MessagesSquare size={29} strokeWidth={2.3} aria-hidden="true" />
      <span className="chat-float-label">Project chat</span>
      <Badge chat={chat} />
    </button>
    {chat.open && <Panel {...{ chat, room, counterpart, project, keys, draft, launcher, entries, view, setView, setSelected,
      selectedEntry, share, working, verification, error, setError, showCard }} />}
  </Context.Provider>;
}

function Badge({ chat }) {
  if (chat.unread) return <span className="chat-count" aria-label={chat.unread + (chat.unread === 1 ? ' unread message' : ' unread messages')}>{chat.unread}</span>;
  return chat.online && <span className="status-dot" aria-label="Online" />;
}

export function ChatButton() {
  const { chat } = useContext(Context);
  return <button className="button button-small button-purple" onClick={() => chat.setOpen(!chat.open)} aria-expanded={chat.open}>
    <MessagesSquare size={18} /> Project chat <Badge chat={chat} />
  </button>;
}

export function useDeliveryChat(index, title, context, versions) {
  const { register, keys, showCard } = useContext(Context);
  useEffect(() => {
    if (!versions) return;
    register(index, versions.map((delivery, i) => ({ title, context, delivery, version: i + 1, index }))
      .filter(entry => entry.delivery.sealPrefix === deliveryFormat));
  }, [register, versions, title, context, index]);
  return { keys: keys.current, showCard };
}

function Panel({ chat, room, counterpart, project, keys, draft, launcher, entries, view, setView, setSelected, selectedEntry, share, working, verification, error, setError, showCard }) {
  const [text, setDraft] = useState(draft.current);
  function setText(value) {
    draft.current = value;
    setDraft(value);
  }
  const [menu, setMenu] = useState(false);
  const log = useRef(null);
  const close = useRef(null);
  const active = chat.messages.length > 0 || !['idle', 'signing', 'error'].includes(chat.status);
  const latest = chat.messages.at(-1)?.id;
  const atBottom = useRef(true);
  useEffect(() => {
    const prior = document.activeElement === document.body ? launcher.current : document.activeElement;
    close.current?.focus({ preventScroll: true });
    const escape = event => { if (event.key === 'Escape') chat.setOpen(false); };
    window.addEventListener('keydown', escape);
    return () => { window.removeEventListener('keydown', escape); prior?.focus({ preventScroll: true }); };
  }, [chat.setOpen, launcher]);
  useEffect(() => {
    if (log.current && atBottom.current) log.current.scrollTop = log.current.scrollHeight;
  }, [latest, view, chat.typing, active]);
  function submit(event) {
    event.preventDefault();
    if (!text.trim() || !chat.online) return;
    try {
      chat.send({ type: 'text', text: text.trim() });
      setText('');
      setError('');
      atBottom.current = true;
    } catch (cause) { setError(message(cause)); }
  }
  function back() {
    setView('messages');
    setError('');
    setSelected('');
    atBottom.current = true;
  }
  function leave() {
    verification.current?.abort();
    setMenu(false);
    setText('');
    keys.current.clear();
    back();
    chat.leave();
  }
  return <aside className="chat-panel" aria-label="Private project chat">
    <header className="chat-head">
      <span className="chat-avatar"><MessagesSquare size={24} strokeWidth={2.3} /></span>
      <div><h2>{counterpart} chat</h2><p title={room.other}>{short(room.other)}</p></div>
      {active && <button className="icon-button" aria-label="Chat settings" aria-expanded={menu} onClick={() => setMenu(!menu)}><MoreHorizontal size={19} /></button>}
      <button ref={close} className="icon-button" aria-label="Minimize chat" onClick={() => chat.setOpen(false)}>{active ? <Minus size={20} /> : <X size={20} />}</button>
    </header>
    <div className="chat-info"><span title={project.title}>{project.title}</span><strong data-online={chat.online}><i />{states[chat.status]}</strong></div>
    {menu && active && <div className="chat-menu">
      <p>Up to 100 texts are encrypted in this browser. Keys last only in this project session. Save a backup before leaving.</p>
      <button onClick={() => { chat.clear(); setMenu(false); }}><Trash2 size={16} /> Clear my text history</button>
      <button onClick={leave}><LogOut size={16} /> Leave chat</button>
    </div>}
    {!active ? <div className="chat-welcome">
      <div className="chat-art" aria-hidden="true"><MessageCircle /><LockKeyhole /></div>
      <h3>Chat privately.</h3>
      <p>Sign a free wallet message to join your {counterpart.toLowerCase()}. Both of you need to be here to send messages and delivery keys.</p>
      {chat.detail && <p role="alert" className="chat-error">{chat.detail}</p>}
      <button className="button button-purple" disabled={chat.status === 'signing'} onClick={chat.start}><ShieldCheck size={19} />
        {chat.status === 'signing' ? 'Check your wallet…' : chat.status === 'error' ? 'Reconnect chat' : 'Sign to join chat'}<ArrowUpRight size={17} />
      </button>
      <small>Text history stays encrypted on this device. A direct connection can reveal your IP to the other participant.</small>
    </div> : view === 'keys' ? <div className="chat-keys">
      <button className="text-link" onClick={back}><ChevronLeft size={16} /> Messages {chat.unread > 0 && <Badge chat={chat} />}</button>
      <h3>Send delivery key</h3>
      <p>Only your project client can receive this key. They can open the matching file and save a backup.</p>
      {chat.status === 'error' ? <button className="button button-small button-purple" onClick={chat.start}>Reconnect chat</button> :
        !chat.online && <p className="chat-note">Your client needs to join before you can send a key.</p>}
      {!entries.length && <p className="chat-note">Submit a private delivery from a funded milestone first.</p>}
      {entries.map(entry => <button key={entry.index + '-' + entry.version} className="chat-select" disabled={working}
        aria-pressed={selectedEntry === entry} onClick={() => showCard(entry.delivery.fileId)}>
        <FileKey2 size={18} /><span>{entry.title} · v{entry.version}</span>{selectedEntry === entry && <Check size={17} />}</button>)}
      {selectedEntry && (keys.current.has(selectedEntry.delivery.fileId) ?
        <button className="button button-purple" disabled={!chat.online || working} onClick={() => share(selectedEntry)}><Send size={17} /> Send key to client</button> :
        <label className="chat-backup">{working ? 'Verifying delivery…' : 'Select a saved key to verify it before sending'}
          <input type="file" accept=".txt" disabled={!chat.online || working} onChange={event => {
            const file = event.target.files[0];
            event.target.value = '';
            if (file) void share(selectedEntry, file);
          }} />
        </label>)}
      {error && <p className="chat-error" role="alert">{error}</p>}
    </div> : <>
      <div ref={log} role="log" aria-label="Messages" className="chat-log" onScroll={event => {
        const box = event.currentTarget;
        atBottom.current = box.scrollHeight - box.clientHeight - box.scrollTop < 60;
      }}>
        <div className="chat-label"><LockKeyhole size={13} /> End-to-end encrypted</div>
        {!chat.messages.length && <div className="chat-empty">
          <span className="chat-avatar"><MessageCircle /></span>
          <h3>{chat.online ? 'Say hello.' : 'Room ready.'}</h3>
          <p>{chat.online ? 'Discuss the work or share a delivery key here.' : 'Ask your ' + counterpart.toLowerCase() + ' to open Project chat and sign in. You can minimize this panel while you wait.'}</p>
        </div>}
        {chat.messages.map(row => <Bubble key={row.id} row={row} keys={keys} entries={entries} />)}
        {chat.typing && <small className="chat-typing" role="status">{counterpart} is typing…</small>}
      </div>
      <footer className="chat-compose">
        {chat.detail && <p className="chat-error" role="status">{chat.detail}</p>}
        {chat.status === 'error' && <button className="button button-small button-purple" onClick={chat.start}>Reconnect chat</button>}
        {error && <p className="chat-error" role="alert">{error}</p>}
        {chat.localOnly && <small>History unavailable. Messages last for this session.</small>}
        <form onSubmit={submit}>
          {room.role === 1 && <button type="button" className="icon-button" aria-label="Send delivery key" title="Send delivery key" onClick={() => showCard(entries[0]?.delivery.fileId || '')}><KeyRound size={20} /></button>}
          <textarea rows={2} aria-label="Message" autoComplete="off" maxLength={2000} placeholder={chat.online ? 'Write a message…' : 'Waiting for ' + counterpart.toLowerCase() + '…'}
            value={text} onChange={e => { setText(e.target.value); chat.notifyTyping(); }}
            onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) submit(e); }} />
          <button className="icon-button" aria-label="Send message" disabled={!text.trim() || !chat.online}><Send size={20} /></button>
        </form>
      </footer>
    </>}
  </aside>;
}

function Bubble({ row, entries, keys }) {
  const [working, setWorking] = useState(false);
  const [error, setError] = useState('');
  const entry = row.fileId && entries.find(e => e.delivery.fileId === row.fileId);
  const code = keys.current.get(row.fileId);
  async function download() {
    setWorking(true);
    setError('');
    try { saveFile(await unlock(entry, code)); }
    catch (cause) { setError(message(cause)); }
    finally { setWorking(false); }
  }
  return <div className={'chat-row' + (row.mine ? ' mine' : '')}>
    <div className="chat-bubble">
      {row.type === 'text' ? <p>{row.text}</p> : <div className="chat-card">
        <strong><FileKey2 size={17} /> Delivery key</strong>
        {entry && code ? <>
          <span>{entry.title} · v{entry.version}</span>
          {!row.mine && <>
            <span>Save the key before leaving this project.</span>
            <button className="button button-small button-purple" disabled={working} onClick={download}><Download size={15} />{working ? 'Opening…' : 'Decrypt & download'}</button>
            <button className="text-link" onClick={() => saveFile(new File([code], 'milestone-' + row.fileId.slice(2, 10) + '.milestone-key.txt', { type: 'text/plain' }))}><ArrowDownToLine size={15} /> Save key backup</button>
          </>}
        </> : <span>Waiting for the matching delivery on Arc…</span>}
        {error && <p role="alert" className="chat-error">{error}</p>}
      </div>}
    </div>
    <small title={new Date(row.time).toLocaleString()}>{clock(row.time)}{row.mine && <>
      {row.state === 'unconfirmed' ? <CircleAlert size={14} /> : row.state === 'sending' ? <Check size={14} /> : <CheckCheck size={15} />}
      {row.state}</>}</small>
  </div>;
}
