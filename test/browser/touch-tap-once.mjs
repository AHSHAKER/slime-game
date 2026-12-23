// Browser regression check (needs playwright-core and @sparticuz/chromium, and the game served on :8765):
// one tap on a phone skill button must cast exactly once, even when it changes the picked skill.
// Run: node test/browser/touch-tap-once.mjs
import chromium from '@sparticuz/chromium';
import { chromium as pw } from 'playwright-core';
const browser = await pw.launch({ executablePath: await chromium.executablePath(), args: chromium.args, headless: true });
const errs = [];
const ctx = await browser.newContext({ viewport: { width: 568, height: 320 }, hasTouch: true, isMobile: true, deviceScaleFactor: 2 }); const page = await ctx.newPage(); page.on('pageerror', e => errs.push(e.stack));
await page.goto('http://localhost:8765/index.html'); await page.waitForTimeout(1500);
await page.evaluate(() => { localStorage.setItem('slime-swipe-hint', '1'); localStorage.setItem('slime-progress-solo', JSON.stringify({ stage: 2, skills: ['bounce', 'water', 'web'], lv: {}, bar: ['bounce', 'water', 'web'] })); window.__start(); });
await page.waitForTimeout(500);
const cdp = await ctx.newCDPSession(page); const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts });
const at = await page.$eval('#tBar [data-i="1"]', b => { const r = b.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; });
await T('touchStart', [{ x: at[0], y: at[1], id: 7 }]); await page.waitForTimeout(80); await T('touchEnd', [{ x: at[0], y: at[1], id: 7 }]);
const castOnce = await page.evaluate(() => window.__game.players[0].cd.water > 0);
let casts = 0; await page.exposeFunction('__count', () => casts++);
await page.evaluate(() => { const g = window.__game, u = g.useSkill.bind(g); g.useSkill = (p, k) => { if (!(p.cd[k] > 0) && k === 'water') window.__count(); return u(p, k); }; });
await page.waitForTimeout(3000);
console.log('water casts in the 3 s after one tap:', casts, '| tap cast it:', castOnce, castOnce && casts === 0 ? 'PASS' : 'FAIL'); if (!castOnce || casts > 0) process.exitCode = 1;
console.log('errors:', errs.length ? errs.join('\n') : 'none');
await browser.close();
