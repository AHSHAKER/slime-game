// Online play without claude.ai: players connect to each other directly over WebRTC
// data channels (a full mesh, at most 5 slimes, so at most 10 links). A small
// signalling channel is used only to find each other and swap connection offers:
// Supabase Realtime "broadcast", spoken here as its plain WebSocket protocol, so
// the game needs no library. If a direct link can't be made (some strict networks),
// the two players still see each other through that channel at a low rate.
//
// It gives the same small interface as the other transports (presence, peers,
// connected, leave), so the game code above it doesn't change.

const STUN = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
const SEND_MS = 50, RELAY_MS = 300, KEEP_MS = 1000, DIRECT_WAIT_MS = 12000, GONE_MS = 6000;

// ---------- signalling: Supabase Realtime broadcast over its WebSocket protocol ----------
export function realtimeSignal(url, topic) {
  const t = 'realtime:' + topic, handlers = [];
  let ws, ref = 0, joined = false, hb = 0;
  const push = (tp, event, payload) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ topic: tp, event, payload, ref: String(++ref), join_ref: tp === t ? '1' : null })); };
  const ready = new Promise((resolve, reject) => {
    try { ws = new WebSocket(url); } catch (e) { reject(e); return; }
    ws.onopen = () => {
      push(t, 'phx_join', { config: { broadcast: { self: false, ack: false }, presence: { enabled: false }, private: false } });
      hb = setInterval(() => push('phoenix', 'heartbeat', {}), 25000);
    };
    ws.onmessage = e => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.topic !== t) return;
      if (m.event === 'phx_reply' && !joined) {
        if (m.payload && m.payload.status === 'ok') { joined = true; resolve(); } else reject(new Error('The online service refused the room.'));
        return;
      }
      if (m.event === 'broadcast' && m.payload && m.payload.event === 'm') for (const h of handlers) h(m.payload.payload);
    };
    ws.onerror = () => reject(new Error('Could not reach the online service.'));
    ws.onclose = () => { joined = false; clearInterval(hb); reject(new Error('The online service closed the connection.')); };
  });
  return {
    ready,
    on: f => handlers.push(f),
    send: msg => push(t, 'broadcast', { type: 'broadcast', event: 'm', payload: msg }),
    ok: () => joined,
    close: () => { clearInterval(hb); joined = false; try { ws.close(); } catch { /* gone */ } }
  };
}

// ---------- the mesh ----------
// signal: from realtimeSignal (or anything with the same shape). onNote(text) tells the player about slow links.
export async function joinMesh(signal, { iceServers = STUN, onNote = () => {}, timeoutMs = 15000 } = {}) {
  await Promise.race([signal.ready, new Promise((_, no) => setTimeout(() => no(new Error('The online service did not answer.')), timeoutMs))]);
  const id = 'r' + Math.random().toString(36).slice(2, 10);
  const links = new Map(); // peer id -> { pc, dc, pres, at, relay, born }
  let mine = {}, dirty = true, lastSend = 0, lastRelay = 0, closed = false;
  const say = m => signal.send({ ...m, from: id });

  function link(pid) {
    let L = links.get(pid);
    if (L) return L;
    const pc = new RTCPeerConnection({ iceServers });
    L = { pc, dc: null, pres: null, at: Date.now(), relay: false, born: Date.now(), told: false };
    links.set(pid, L);
    const useDc = dc => {
      L.dc = dc;
      dc.onmessage = e => { try { L.pres = JSON.parse(e.data); L.at = Date.now(); if (L.relay) { L.relay = false; } } catch { /* bad packet */ } };
      dc.onopen = () => { dirty = true; };
    };
    pc.onicecandidate = e => { if (e.candidate) say({ t: 'ice', to: pid, c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') goRelay(pid, L); };
    if (id < pid) { // the lower id starts the call, so two players never both offer
      useDc(pc.createDataChannel('p', { ordered: false, maxRetransmits: 0 }));
      pc.createOffer().then(o => pc.setLocalDescription(o)).then(() => say({ t: 'sdp', to: pid, d: pc.localDescription.toJSON ? pc.localDescription.toJSON() : pc.localDescription })).catch(() => goRelay(pid, L));
    } else pc.ondatachannel = e => useDc(e.channel);
    return L;
  }
  function goRelay(pid, L) {
    if (L.relay) return;
    L.relay = true; L.at = Date.now(); dirty = true;
    if (!L.told) { L.told = true; onNote('A direct link to one player could not be made, so they go through a slower path. Play still works, a little less smoothly.'); }
  }

  signal.on(async m => {
    if (closed || !m || m.from === id || (m.to && m.to !== id)) return;
    if (m.t === 'hi') { link(m.from); say({ t: 'here', to: m.from }); return; }
    if (m.t === 'here') { link(m.from); return; }
    if (m.t === 'bye') { const L = links.get(m.from); if (L) { try { L.pc.close(); } catch { /* gone */ } links.delete(m.from); } return; }
    if (m.t === 'rel') { const L = link(m.from); if (!(L.dc && L.dc.readyState === 'open')) { L.pres = m.p; L.at = Date.now(); } return; }
    const L = link(m.from);
    try {
      if (m.t === 'sdp') {
        await L.pc.setRemoteDescription(m.d);
        if (m.d.type === 'offer') { await L.pc.setLocalDescription(await L.pc.createAnswer()); say({ t: 'sdp', to: m.from, d: L.pc.localDescription.toJSON ? L.pc.localDescription.toJSON() : L.pc.localDescription }); }
        for (const c of L.early || []) await L.pc.addIceCandidate(c).catch(() => {});
        L.early = null;
      } else if (m.t === 'ice') {
        if (!L.pc.remoteDescription) (L.early = L.early || []).push(m.c);
        else await L.pc.addIceCandidate(m.c).catch(() => {});
      }
    } catch { goRelay(m.from, L); }
  });

  // say hello a few times, in case an early message is lost
  let hellos = 0;
  const hello = () => { if (!closed && hellos++ < 5) { say({ t: 'hi' }); setTimeout(hello, 2000); } };
  hello();

  const timer = setInterval(() => {
    const now = Date.now();
    if (!signal.ok() && !links.size) return;
    let needRelay = false;
    for (const [pid, L] of links) {
      const open = L.dc && L.dc.readyState === 'open';
      if (!open && now - L.born > DIRECT_WAIT_MS) goRelay(pid, L);
      if (!open) needRelay = true; // until the direct link opens, players still see each other through the slower path
      if (L.relay && !open && now - L.at > GONE_MS) { try { L.pc.close(); } catch { /* gone */ } links.delete(pid); }
    }
    if (dirty && now - lastSend > SEND_MS || now - lastSend > KEEP_MS) {
      const text = JSON.stringify(mine);
      for (const L of links.values()) if (L.dc && L.dc.readyState === 'open') { try { L.dc.send(text); } catch { /* full */ } }
      dirty = false; lastSend = now;
    }
    if (needRelay && now - lastRelay > RELAY_MS) { say({ t: 'rel', p: mine }); lastRelay = now; }
  }, 20);
  const bye = () => say({ t: 'bye' });
  addEventListener('pagehide', bye);

  return {
    presence: p => { Object.assign(mine, p); dirty = true; },
    peers: () => [{ peer: id, me: true, pres: mine }, ...[...links].filter(([, L]) => L.pres).map(([peer, L]) => ({ peer, me: false, pres: L.pres }))],
    connected: () => signal.ok() || [...links.values()].some(L => L.dc && L.dc.readyState === 'open'),
    links: () => { let direct = 0, relay = 0; for (const L of links.values()) { if (L.dc && L.dc.readyState === 'open') direct++; else if (L.relay) relay++; } return { direct, relay }; },
    leave: () => { closed = true; bye(); clearInterval(timer); removeEventListener('pagehide', bye); for (const L of links.values()) { try { L.pc.close(); } catch { /* gone */ } } signal.close(); }
  };
}
