// Shared by the real-server tests: everyone must sign in now, so tests register a throwaway account and send its session token in the hello.
export async function newAccount(port, prefix = 'T') {
  const name = prefix + Math.random().toString(36).slice(2, 9);
  const r = await fetch(`http://127.0.0.1:${port}/api/auth/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name, password: 'test-password-123' }) });
  const j = await r.json(); if (!j.token) throw new Error('register failed: ' + JSON.stringify(j)); return j.token;
}
