// Failed admin logins. One address locks itself out after 5 bad tries (doubling each time). When many addresses fail at once, any address
// that has already failed is held back too, but an address with a clean record still gets a try: nobody else can lock the owner out.
const WINDOW = 600000, GLOBAL_MAX = 25;
export function createThrottle(now = Date.now) {
  const fails = new Map(), recent = [];
  const trim = () => { while (recent.length && now() - recent[0] > WINDOW) recent.shift(); };
  return {
    blocked(ip) { trim(); const f = fails.get(ip); return !!f && (now() < f.until || (recent.length >= GLOBAL_MAX && now() - f.last < WINDOW)); },
    failed(ip) {
      const f = fails.get(ip) || { n: 0, until: 0, strikes: 0, last: 0 }; f.last = now();
      if (++f.n >= 5) { f.strikes++; f.until = now() + Math.min(3600000, 60000 * 2 ** (f.strikes - 1)); f.n = 0; }
      fails.set(ip, f); recent.push(now()); if (recent.length > 1000) recent.shift();
    },
    ok(ip) { fails.delete(ip); },
    sweep() { for (const [ip, f] of fails) if (now() > f.until && now() - f.last > WINDOW) fails.delete(ip); },
  };
}
