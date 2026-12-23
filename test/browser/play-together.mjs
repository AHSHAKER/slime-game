// Browser regression check for online play (needs playwright-core and @sparticuz/chromium, and the game served on :8765).
// A fake claude.use('room') (fake-room.js, BroadcastChannel based) stands in for claude.ai.
// Checks: host from Play together keeps the player's own slime; a friend joins from the in-game menu (save + come back);
// when claude.use('room') gives nothing, Host and Join are switched off and the screen says why.
// Run: node test/browser/play-together.mjs
import chromium from '@sparticuz/chromium';
import { chromium as pw } from 'playwright-core';
import { readFileSync } from 'fs';
const fake = readFileSync(new URL('./fake-room.js', import.meta.url), 'utf8');
const browser = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
const errs = [], fail = m => { console.error('FAIL', m); process.exitCode = 1; };
const SAVE = JSON.stringify({ stage: 3, skills: ['bounce', 'water', 'frost', 'fireball'], lv: { water: 5 }, bar: ['water', 'frost', 'fireball'], zone: 2, eats: 30 });
async function open(ctx, mode, save) {
  const pg = await ctx.newPage(); pg.on('pageerror', e => errs.push(e.stack));
  await pg.addInitScript(`window.__fakeRoomMode = ${JSON.stringify(mode)};` + fake);
  await pg.goto('http://localhost:8765/index.html'); await pg.waitForTimeout(1200);
  if (save) await pg.evaluate(s => { localStorage.setItem('slime-progress-solo', s); localStorage.setItem('slime-swipe-hint', '1'); }, SAVE);
  return pg;
}
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const host = await open(ctx, 'ok', true);
await host.click('#togetherBtn'); await host.click('#hostBtn'); await host.waitForTimeout(1500);
const code = await host.evaluate(() => window.__game.net && window.__game.net.code);
if (!code) fail('host did not open a room');
if (await host.evaluate(() => window.__game.players[0].stage) !== 3) fail('host lost the solo slime');
if (!(await host.$eval('#party', e => e.textContent)).includes('Waiting for friends')) fail('party list does not say it waits for friends');
const guest = await open(ctx, 'ok', false);
await guest.click('#startBtn'); await guest.waitForTimeout(400); await guest.evaluate(() => window.__closeStory && window.__closeStory());
await guest.click('#menuBtn'); await guest.click('#pause [data-open="together"]');
await guest.fill('#codeIn', code); await guest.click('#joinBtn'); await guest.waitForTimeout(4500);
if (await guest.evaluate(() => window.__game.net && window.__game.net.code) !== code) fail('friend did not join from the menu');
if (await host.evaluate(() => window.__game.players.length) !== 2) fail('host does not see the friend');
const off = await open(await browser.newContext(), 'null', true); await off.waitForTimeout(400);
if (!(await off.$eval('#hostBtn', b => b.disabled))) fail('Host stays clickable when there is no room');
if (!/not available/.test(await off.$eval('#tgWhy', e => e.textContent))) fail('no reason given when there is no room');
if (errs.length) fail(errs.join('\n'));
if (!process.exitCode) console.log('PASS play together');
await browser.close();
