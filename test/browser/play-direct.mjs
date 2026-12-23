// Browser check for online play on the game's own page (needs playwright-core and @sparticuz/chromium,
// and the game served on :8765). Two separate browsers (no shared storage) host and join over real WebRTC
// links, introduced by a local stand-in for Supabase Realtime (signal-server.mjs). Then a third player whose
// direct links are blocked must still appear through the slower relay path.
// Run: node test/browser/play-direct.mjs
import chromium from '@sparticuz/chromium';
import { chromium as pw } from 'playwright-core';
import { startSignalServer } from './signal-server.mjs';
// GAME_URL=https://... checks a live page against the real service instead (the signal counts are then skipped)
const LIVE = process.env.GAME_URL;
const sig = LIVE ? null : await startSignalServer(8790);
const URL = LIVE || 'http://localhost:8765/index.html?signal=ws://localhost:8790/realtime/v1/websocket?vsn=1.0.0';
const PHONE = !!process.env.PHONE;
const browsers = [], errs = [], fail = m => { console.error('FAIL', m); process.exitCode = 1; };
// blocks every direct link of the page it runs in: no ICE candidates go out or come in
const NO_DIRECT = `(() => { const R = window.RTCPeerConnection; window.RTCPeerConnection = function (c) { const pc = new R(c);
  Object.defineProperty(pc, 'onicecandidate', { set() {}, get() { return null; } }); pc.addIceCandidate = () => Promise.resolve(); return pc; }; })();`;
async function player(name, block) {
  const b = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true }); browsers.push(b);
  const pg = await (await b.newContext(PHONE && name === 'Guesty' ? { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 } : { viewport: { width: 1280, height: 720 } })).newPage();
  pg.on('pageerror', e => errs.push(name + ': ' + e.stack));
  if (block) await pg.addInitScript(NO_DIRECT);
  await pg.goto(URL); await pg.waitForTimeout(800);
  await pg.evaluate(n => { localStorage.setItem('slime-swipe-hint', '1'); localStorage.setItem('slime-name', n); }, name);
  await pg.fill('#nick', name);
  return pg;
}
const host = await player('Hosty');
if (!/no account/.test(await host.$eval('#tgWhy', e => e.textContent))) fail('Play together does not offer direct online play');
await host.click('#togetherBtn'); await host.click('#hostBtn'); await host.waitForTimeout(1500);
const code = await host.evaluate(() => window.__game.net && window.__game.net.code);
if (!code) fail('host did not open a room');
const guest = await player('Guesty');
await guest.click('#togetherBtn'); await guest.fill('#codeIn', code); await guest.click('#joinBtn');
if (process.env.SHOTS) setTimeout(() => guest.screenshot({ path: process.env.SHOTS + '/guest.png' }).catch(() => {}), 4000);
await guest.waitForTimeout(5000);
const names = await host.evaluate(() => window.__game.players.map(p => p.name).join(','));
console.log('host sees', names, '| links', JSON.stringify(await host.evaluate(() => window.__game.net.room.links())));
if (!/Guesty/.test(names)) fail('host does not see the friend');
if (!(await guest.evaluate(() => window.__game.enemies.length > 0))) fail('friend gets no enemies from the host');
const x0 = await host.evaluate(() => window.__game.players.find(p => p.remote).x);
await guest.keyboard.down('KeyD'); await guest.waitForTimeout(900); await guest.keyboard.up('KeyD'); await guest.waitForTimeout(400);
const x1 = await host.evaluate(() => window.__game.players.find(p => p.remote).x);
console.log('friend moved on host screen by', Math.round(x1 - x0));
if (x1 - x0 < 20) fail('friend movement does not reach the host');
if (sig) {
  const before = sig.sent();
  await host.waitForTimeout(3000);
  console.log('signal messages in 3 s with direct links:', sig.sent() - before);
  if (sig.sent() - before > 10) fail('direct play still sends game updates through the signalling service');
}
// a third player whose direct links can't be made
const third = await player('Blocky', true);
await third.click('#togetherBtn'); await third.fill('#codeIn', code); await third.click('#joinBtn');
await third.waitForTimeout(17000);
const all = await host.evaluate(() => window.__game.players.map(p => p.name).join(','));
console.log('host sees', all, '| links', JSON.stringify(await host.evaluate(() => window.__game.net.room.links())), '| party:', await host.$eval('#party small.warn, #party small.ok', e => e.textContent));
if (!/Blocky/.test(all)) fail('player behind a blocked network never appears');
if (!String(await third.evaluate(() => window.__rtcNote)).includes('slower path')) fail('no note about the slow link');
if (errs.length) fail(errs.join('\n'));
if (!process.exitCode) console.log('PASS direct online play');
for (const b of browsers) await b.close(); if (sig) sig.close();
