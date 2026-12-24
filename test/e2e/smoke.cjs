// The quick check CI runs on every change: the built game starts, draws a singleplayer world, and joins its own server.
// Unit tests draw nothing, so this is what catches a dependency update that leaves the game unable to start.
const { signIn, newWorld } = require('./helpers.cjs');
const { chromium } = require('playwright');
const URL = (process.argv[2] || 'http://localhost:8090/').replace(/\/*$/, '/');
let fails = 0; const ok = (n, c, x = '') => { console.log(c ? 'PASS' : 'FAIL', n, x); if (!c) fails++; };
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await b.newContext({ viewport: { width: 640, height: 400 } }); await signIn(ctx, URL, 'Smoke');
  const p = await ctx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  const is = src => p.waitForFunction(s => typeof window.__eval === 'function' && window.__eval(s), src, { timeout: 120000 });
  await p.goto(URL + '?e2e=1'); await is('P.ready'); ok('game starts', true);
  await newWorld(p, { name: 'Smoke', seed: 'smoke1' }); ok('singleplayer world is playing', true);
  await p.goto(URL + '?e2e=1'); await is('P.ready');
  await p.evaluate(() => window.__eval('launch(location.host,"main","")')); await is('mp&&myId>0'); ok('joined the server', true);
  await p.waitForTimeout(2000);
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close(); process.exit(fails ? 1 : 0);
})().catch(e => { console.log('FAIL', e.message.slice(0, 300)); process.exit(1); });
