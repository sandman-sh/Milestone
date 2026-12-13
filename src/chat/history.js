import { createStore, del, get, set, update } from 'idb-keyval';

const encoder = new TextEncoder();
const store = createStore('milestone-chat', 'local');
const maxMessages = 100;
const index = room => room.id + ':' + room.me;
const keyName = room => 'device:' + index(room);

// Only text history survives a reload. Never serialize delivery cards, wallet
// signatures, session secrets, or delivery keys to the browser history store.
export function historyRows(messages) {
  return messages.filter(m => m.type === 'text' && !/ms1-[a-f0-9]{64}/i.test(m.text))
    .slice(-maxMessages).map(({ id, text, mine, time, state }) => ({
      type: 'text', id, text, mine, time, state: state === 'sending' ? 'unconfirmed' : state,
    }));
}

export async function localHistory(room) {
  const keyId = keyName(room);
  const id = index(room);
  const additionalData = encoder.encode(id);
  if (!await get(keyId, store)) {
    const fresh = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    await update(keyId, existing => existing || fresh, store);
  }
  const key = await get(keyId, store);
  const saved = await get(id, store);
  const messages = saved ? JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({
    name: 'AES-GCM', iv: saved.iv, additionalData,
  }, key, saved.data))) : [];
  let queue = Promise.resolve();
  return {
    messages,
    save(rows) {
      const clean = historyRows(rows);
      queue = queue.catch(() => {}).then(async () => {
        if (!clean.length) return del(id, store);
        const iv = crypto.getRandomValues(new Uint8Array(12));
        const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, encoder.encode(JSON.stringify(clean)));
        await set(id, { iv, data }, store);
      });
      return queue;
    },
  };
}
