// A tiny stand-in for Supabase Realtime, for tests only: the WebSocket protocol subset the game uses
// (phx_join, heartbeat, broadcast to the other members of a topic). No dependencies.
// Run: node test/browser/signal-server.mjs [port]   (default 8790)
import http from 'node:http';
import crypto from 'node:crypto';

export function startSignalServer(port = 8790) {
  const topics = new Map(); // topic -> Set(socket)
  let sent = 0;
  const server = http.createServer((q, r) => { r.writeHead(426); r.end(); });
  server.on('upgrade', (req, sock) => {
    if (!req.url.startsWith('/realtime/v1/websocket')) { sock.destroy(); return; }
    const key = crypto.createHash('sha1').update(req.headers['sec-websocket-key'] + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${key}\r\n\r\n`);
    let buf = Buffer.alloc(0); const mine = new Set();
    const send = obj => {
      const data = Buffer.from(JSON.stringify(obj)); let head;
      if (data.length < 126) head = Buffer.from([0x81, data.length]);
      else if (data.length < 65536) { head = Buffer.alloc(4); head[0] = 0x81; head[1] = 126; head.writeUInt16BE(data.length, 2); }
      else { head = Buffer.alloc(10); head[0] = 0x81; head[1] = 127; head.writeBigUInt64BE(BigInt(data.length), 2); }
      try { sock.write(Buffer.concat([head, data])); } catch { /* closed */ }
    };
    sock.send = send;
    const onMsg = m => {
      if (m.topic === 'phoenix' && m.event === 'heartbeat') return send({ topic: 'phoenix', event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: m.ref });
      if (m.event === 'phx_join') { if (!topics.has(m.topic)) topics.set(m.topic, new Set()); topics.get(m.topic).add(sock); mine.add(m.topic); return send({ topic: m.topic, event: 'phx_reply', payload: { status: 'ok', response: {} }, ref: m.ref, join_ref: m.join_ref }); }
      if (m.event === 'broadcast' && mine.has(m.topic)) for (const o of topics.get(m.topic)) if (o !== sock) { sent++; o.send({ topic: m.topic, event: 'broadcast', payload: m.payload, ref: null }); }
    };
    sock.on('data', d => {
      buf = Buffer.concat([buf, d]);
      while (buf.length >= 2) {
        const op = buf[0] & 15; let len = buf[1] & 127, off = 2;
        if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4; }
        else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10; }
        const masked = buf[1] & 128; if (buf.length < off + (masked ? 4 : 0) + len) return;
        const mask = masked ? buf.subarray(off, off + 4) : null; off += masked ? 4 : 0;
        const body = Buffer.from(buf.subarray(off, off + len)); if (mask) for (let i = 0; i < body.length; i++) body[i] ^= mask[i & 3];
        buf = buf.subarray(off + len);
        if (op === 8) { sock.end(); return; }
        if (op === 1) { try { onMsg(JSON.parse(body.toString())); } catch { /* bad */ } }
      }
    });
    const drop = () => { for (const t of mine) topics.get(t)?.delete(sock); };
    sock.on('close', drop); sock.on('error', drop);
  });
  return new Promise(res => server.listen(port, () => res({ close: () => server.close(), sent: () => sent })));
}

if (import.meta.url === `file://${process.argv[1]}`) { const p = +process.argv[2] || 8790; await startSignalServer(p); console.log('signal server on', p); }
