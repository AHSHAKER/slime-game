// A stand-in for claude.use('room') across pages of one browser, for testing the real title buttons.
(() => {
  const me = 'p' + Math.random().toString(36).slice(2, 8);
  function makeRoom(name) {
    const ch = new BroadcastChannel('fake-room-' + name), peers = new Map(); let mine = {}, onPeers = [];
    const beat = () => ch.postMessage({ id: me, pres: mine });
    ch.onmessage = e => { const m = e.data; if (m.bye) peers.delete(m.id); else { peers.set(m.id, { pres: m.pres, at: Date.now() }); if (m.hello) beat(); } };
    setInterval(beat, 300); ch.postMessage({ id: me, pres: mine, hello: true });
    return {
      onConnection(up) { setTimeout(up, 10); },
      presence(p) { mine = { ...mine, ...p }; beat(); return Promise.resolve(); },
      peers() { const out = [{ peer: me, isMe: true, sameTab: true, presence: mine }]; for (const [id, v] of peers) if (Date.now() - v.at < 3000) out.push({ peer: id, isMe: false, presence: v.pres }); return out; },
      connected() { return true; },
      leave() { ch.postMessage({ id: me, bye: true }); return Promise.resolve(); },
      join(n) { return Promise.resolve(makeRoom(name + '/' + n)); }
    };
  }
  const mode = window.__fakeRoomMode || 'ok';
  window.claude = { use: name => name !== 'room' ? Promise.resolve(null) : mode === 'null' ? new Promise(r => setTimeout(() => r(null), 200)) : Promise.resolve(makeRoom('main')) };
})();
