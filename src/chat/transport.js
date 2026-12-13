import { Peer } from 'peerjs';
import { hello, secureChannel } from './crypto.js';

// Single ordered WebRTC channel per project. Only the client dials, so both
// participants can join simultaneously without negotiating duplicate channels.
export function join(session, onState, onPacket) {
  const { id, role } = session.room;
  const peerId = n => 'ms1-' + id + '-' + n;
  const peer = new Peer(peerId(role), { debug: 0, secure: true });
  let active, retry, stopped = false;
  const expire = setTimeout(() => stop('Session expired. Sign again to reconnect.'), Math.max(1, session.expires - Date.now()));
  const starting = setTimeout(() => {
    if (!peer.open) stop('The chat service is unreachable. Try again.');
  }, 18000);

  function stop(error) {
    if (stopped) return;
    stopped = true;
    clearTimeout(retry);
    clearTimeout(expire);
    clearTimeout(starting);
    active?.close();
    peer.destroy();
    if (error) onState('error', error);
  }
  function wait(detail = '') {
    if (stopped || active || !peer.open) return;
    onState('waiting', detail);
    if (role === 0) {
      clearTimeout(retry);
      retry = setTimeout(dial, 6000);
    }
  }
  function dial() {
    if (stopped || active || !peer.open) return;
    try { attach(peer.connect(peerId(1), { reliable: true, serialization: 'raw' })); }
    catch { wait('Could not connect. Retrying…'); }
  }

  function attach(connection) {
    if (stopped || active || !connection || connection.peer !== peerId(1 - role)) {
      connection?.close();
      return;
    }
    const local = hello(session);
    let channel, connected = false, closed = false;
    let inbound = Promise.resolve(), outbound = Promise.resolve(), backlog = 0;
    let lastSeen = Date.now();
    const timer = setTimeout(() => close('Connection timed out. Retrying…'), 20000);
    const heartbeat = setInterval(() => {
      if (!connected) return;
      if (Date.now() - lastSeen > 45000 || Date.now() >= channel.expires) close();
      else send({ type: 'ping' });
    }, 10000);
    function close(detail) {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      clearInterval(heartbeat);
      active = null;
      connection.close();
      wait(detail);
    }
    function send(packet) {
      if (closed || !channel || !connection.open) return false;
      outbound = outbound.then(async () => {
        const encoded = await channel.seal(packet);
        if (!closed) connection.send(encoded);
      }).catch(() => close('Connection interrupted. Retrying…'));
      return true;
    }
    active = { close, send: packet => connected && send(packet) };
    connection.on('open', () => {
      if (closed) return;
      onState('verifying');
      connection.send(JSON.stringify(local));
    });
    connection.on('data', raw => {
      if (closed) return;
      if (++backlog > 256 || typeof raw !== 'string' || raw.length > 28000) return close();
      inbound = inbound.then(async () => {
        if (closed) return;
        if (!channel) {
          if (raw.length > 1024) return close();
          channel = await secureChannel(session, local, JSON.parse(raw));
          send({ type: 'ready' });
          return;
        }
        const packet = await channel.open(raw);
        if (closed) return;
        lastSeen = Date.now();
        if (!connected) {
          if (packet.type !== 'ready') return close();
          connected = true;
          clearTimeout(timer);
          onState('online');
        } else if (packet.type !== 'ping') onPacket(packet);
      }).catch(() => close('Wallet or message authentication failed.')).finally(() => { backlog--; });
    });
    connection.on('close', () => close());
    connection.on('error', () => close());
  }

  peer.on('connection', conn => role === 1 ? attach(conn) : conn.close());
  peer.on('call', call => call.close());
  peer.on('open', () => {
    clearTimeout(starting);
    wait();
    if (!role) { clearTimeout(retry); dial(); }
  });
  peer.on('disconnected', () => {
    if (!stopped) stop('Signaling disconnected. Reconnect to resume chat.');
  });
  peer.on('error', error => {
    if (error.type === 'peer-unavailable' || error.type === 'webrtc') {
      if (active) active.close();
      else wait();
    } else if (error.type === 'unavailable-id') {
      stop('Chat is already open for this wallet. Close the other session and retry.');
    } else stop('Unable to reach the chat service. Please retry.');
  });
  return { send: packet => Boolean(active?.send(packet)), close: () => stop() };
}
