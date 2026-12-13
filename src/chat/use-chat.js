import { useEffect, useRef, useState } from 'react';
import { stringToHex } from 'viem';
import { signSession } from './crypto';
import { localHistory } from './history';
import { message } from '../wallet';

const validId = id => typeof id === 'string' && /^[0-9a-f-]{36}$/.test(id);
const secret = /ms1-[a-f0-9]{64}/i;
const maxRows = 150;

export function useChat(room, provider, keys, showingMessages) {
  const [status, setStatus] = useState('idle');
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState('');
  const [messages, setMessages] = useState([]);
  const [typing, setTyping] = useState(false);
  const [localOnly, setLocalOnly] = useState(false);
  const transport = useRef(null);
  const attempt = useRef(0);
  const history = useRef(null);
  const typingTimer = useRef();
  const lastTyping = useRef(0);
  const [visible, setVisible] = useState(!document.hidden);
  const online = status === 'online';
  const unread = messages.filter(m => !m.mine && !m.read).length;

  useEffect(() => {
    const update = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', update);
    return () => {
      document.removeEventListener('visibilitychange', update);
      attempt.current++;
      transport.current?.close();
      clearTimeout(typingTimer.current);
    };
  }, []);
  useEffect(() => {
    if (history.current) history.current.save(messages).catch(() => setLocalOnly(true));
  }, [messages]);

  useEffect(() => {
    if (!open || !visible || !showingMessages || !unread || !online) return;
    for (const m of messages) {
      if (!m.mine && !m.read) transport.current?.send({ type: 'read', id: m.id });
    }
    setMessages(rows => rows.map(m => !m.mine && !m.read ? { ...m, read: true } : m));
  }, [online, open, visible, showingMessages, messages, unread]);

  function state(next, info = '') {
    setStatus(next);
    setDetail(info);
    if (next !== 'online') {
      setTyping(false);
      setMessages(rows => rows.map(m => m.state === 'sending' ? { ...m, state: 'unconfirmed' } : m));
    }
  }

  function receive(packet) {
    const { id, type } = packet;
    if (type === 'typing') {
      setTyping(true);
      clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 2500);
      return;
    }
    if (!validId(id)) return;
    if (type === 'delivered' || type === 'read') {
      setMessages(rows => rows.map(m => m.mine && m.id === id && m.state !== 'read' ? { ...m, state: type } : m));
      return;
    }
    const row = { id, type, mine: false, read: false, time: Date.now() };
    if (type === 'text' && typeof packet.text === 'string' && packet.text.trim() && packet.text.length <= 2000 && !secret.test(packet.text)) {
      row.text = packet.text;
    } else if (type === 'key' && room.role === 0 && typeof packet.fileId === 'string' &&
        /^0x[\da-f]{64}$/.test(packet.fileId) && typeof packet.code === 'string' && /^ms1-[\da-f]{64}$/.test(packet.code)) {
      row.fileId = packet.fileId;
      keys.current.set(packet.fileId, packet.code);
    } else return;
    setTyping(false);
    setMessages(rows => rows.some(m => m.id === id) ? rows : [...rows, row].slice(-maxRows));
    transport.current?.send({ type: 'delivered', id });
  }

  async function start() {
    const ticket = ++attempt.current;
    transport.current?.close();
    state('signing');
    try {
      const session = await signSession(room, text => provider.request({
        method: 'personal_sign', params: [stringToHex(text), room.me],
      }));
      if (ticket !== attempt.current) return;
      state('connecting');
      const { join } = await import('./transport');
      if (ticket !== attempt.current) return;
      if (!history.current) {
        const storage = await localHistory(room).catch(() => null);
        if (ticket !== attempt.current) return;
        if (storage) {
          history.current = storage;
          setMessages(storage.messages.map(m => ({ ...m, read: true })));
        } else setLocalOnly(true);
      }
      if (ticket !== attempt.current) return;
      transport.current = join(session, state, receive);
    } catch (error) {
      if (ticket === attempt.current) state('error', message(error));
    }
  }

  function leave() {
    attempt.current++;
    transport.current?.close();
    transport.current = null;
    history.current = null;
    setLocalOnly(false);
    clearTimeout(typingTimer.current);
    setMessages([]);
    state('idle');
  }
  function send(payload) {
    if (payload.type === 'text' && secret.test(payload.text)) throw new Error('Use Send delivery key to keep the code out of saved text.');
    const id = crypto.randomUUID();
    if (!transport.current?.send({ ...payload, id })) throw new Error('Wait for the other wallet to connect.');
    const { type, text, fileId } = payload;
    const row = { id, type, text, fileId, time: Date.now(), mine: true, state: 'sending' };
    setMessages(rows => [...rows, row].slice(-maxRows));
  }
  function notifyTyping() {
    if (online && Date.now() - lastTyping.current > 1200) {
      lastTyping.current = Date.now();
      transport.current.send({ type: 'typing' });
    }
  }
  return { open, setOpen, start, leave, online, status, detail, unread, typing, messages, send,
    localOnly, notifyTyping, clear: () => setMessages(rows => rows.filter(m => m.type === 'key')) };
}
