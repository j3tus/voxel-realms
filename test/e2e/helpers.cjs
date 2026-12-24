// Shared by the browser tests. Every server asks players to sign in, so tests register throwaway accounts first.
// A server allows 5 new accounts per address per hour: run each test against a fresh DATA_DIR (test/e2e/run.sh does).
const tokens = new Map(), PASSWORD = 'e2e-password-123';
const root = url => new URL(url).origin;

/** Session token for this account name, registering it the first time. */
async function account(url, name = 'Tester') {
  const key = root(url) + ' ' + name;
  if (!tokens.has(key)) {
    const r = await fetch(root(url) + '/api/auth/register', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, password: PASSWORD }) });
    const j = await r.json(); if (!j.token) throw new Error('register ' + name + ': ' + JSON.stringify(j));
    tokens.set(key, j.token);
  }
  return tokens.get(key);
}

/** Make the browser context already signed in to this server (call before the first page load). */
async function signIn(context, url, name) {
  const token = await account(url, name);
  await context.addInitScript(([k, t]) => { try { localStorage.setItem(k, t); } catch { /* blank page */ } }, ['vr_tok:' + root(url), token]);
}

/** From the title screen: make a new singleplayer world and start playing it. */
async function newWorld(page, { name = 'Test', seed = 'test1', mode = 'survival', type = 'flat' } = {}) {
  const ready = () => page.waitForFunction(() => typeof window.__eval === 'function' && window.__eval('P.ready'), null, { timeout: 120000 });
  await page.click('#b-play'); await page.click('#b-newworld'); await page.fill('#wname', name); await page.fill('#seedin', seed);
  await page.click(`[data-mode=${mode}]`); await page.click(`[data-type=${type}]`);
  await Promise.all([page.waitForEvent('load'), page.click('#b-create')]); await ready();
  await page.click('.wcard.cur .wb button >> nth=0');
  await page.waitForFunction(() => window.__eval('started'), null, { timeout: 60000 });
  await page.evaluate(() => window.__eval("{ const e=document.getElementById('clickplay'); if(e) e.style.display='none'; needClick=false; }"));
}
module.exports = { account, signIn, newWorld };
