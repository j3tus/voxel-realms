import { isWater } from './fluid.js';
// Weapon definitions shared by the server (authoritative) and the client (HUD, fire rate / ammo).
/** every player has this much health (the HUD shows it as a number and a bar) */
export const MAX_HP = 100;
/** Hit zones. The head multiplier is per weapon (below); limbs hurt less, so aiming for the chest is the safe play and headshots are the skill shot. */
export const ZONE_MULT = { head: 0, chest: 1, arm: .85, leg: .7 };
export const ZONES = ['head', 'chest', 'arm', 'leg'];
// dmg: per pellet (before zone + range). head: headshot multiplier. fall: [full-damage distance, damage multiplier at max range]. spread: hip-fire cone; ads: ADS multiplier;
// bloom: spread added per shot (decays at 'recover'/s, capped at bloomMax). kick: [pitch, yaw] camera recoil (radians). zoom: ADS magnification.
export const WEAPONS = [
  { id: 'pistol',  name: 'Pistol',  dmg: 26, head: 2.2, pellets: 1, spread: .016, ads: .3, bloom: .014, bloomMax: .05, recover: .3,   kick: [.022, .006], zoom: 1.15, fall: [16, .55], rate: .2,   mag: 12, reload: 1.4, range: 60,  auto: false },
  { id: 'rifle',   name: 'Rifle',   dmg: 19, head: 2.3, pellets: 1, spread: .015, ads: .3, bloom: .007, bloomMax: .06, recover: .035, kick: [.013, .008], zoom: 1.5,  fall: [24, .55], rate: .095, mag: 30, reload: 2.2, range: 85,  auto: true },
  { id: 'shotgun', name: 'Shotgun', dmg: 13, head: 1.4, pellets: 8, spread: .05,  ads: .75, bloom: 0,    bloomMax: 0,   recover: 1,    kick: [.075, .012], zoom: 1.15, fall: [5, .2],   rate: .9,   mag: 6,  reload: 3,   range: 22,  auto: false },
  { id: 'sniper',  name: 'Sniper',  dmg: 100, head: 2,  pellets: 1, spread: .05,  ads: .01, bloom: .02,  bloomMax: .06, recover: .2,   kick: [.1, .012],   zoom: 4,    fall: [200, 1],  rate: 1.3,  mag: 5,  reload: 3.2, range: 200, auto: false },
];
/** which body part a bullet struck. (hx,hy,hz) = hit point, q = the victim { x, y, z, yaw }. Head is the top 0.38 blocks, legs the bottom 0.78, arms the outer edges of the torso. */
export function hitZone(hx, hy, hz, q) {
  const ry = hy - q.y; if (ry >= 1.42) return 'head'; if (ry < .78) return 'leg';
  const yaw = +q.yaw || 0, lat = (hx - q.x) * Math.cos(yaw) - (hz - q.z) * Math.sin(yaw); // distance sideways from the body's centre line
  return Math.abs(lat) > .2 ? 'arm' : 'chest';
}
/** damage for one bullet that travelled `dist` blocks and hit `zone` */
export function bulletDamage(wp, dist, zone) {
  const fo = wp.fall ? Math.max(wp.fall[1], 1 - Math.max(0, dist - wp.fall[0]) / Math.max(1, wp.range - wp.fall[0]) * (1 - wp.fall[1])) : 1;
  const zm = zone === 'head' ? (wp.head || 2) : (ZONE_MULT[zone] ?? 1);
  return Math.max(1, Math.round(wp.dmg * fo * zm));
}
export const HEAD_MULT = 1.6;

/** Ray vs axis-aligned box (slab method). Returns the entry distance or -1. */
export function rayBox(ox, oy, oz, dx, dy, dz, x0, y0, z0, x1, y1, z1) {
  let tmin = 0, tmax = Infinity;
  for (const [o, d, a, b] of [[ox, dx, x0, x1], [oy, dy, y0, y1], [oz, dz, z0, z1]]) {
    if (Math.abs(d) < 1e-9) { if (o < a || o > b) return -1; continue; }
    let t1 = (a - o) / d, t2 = (b - o) / d; if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1); tmax = Math.min(tmax, t2); if (tmin > tmax) return -1;
  }
  return tmin;
}

/** Distance to the first solid block along the ray (0.2 step march), or `max` if clear. */
export function rayBlocks(getB, ox, oy, oz, dx, dy, dz, max) {
  for (let t = 0; t < max; t += .2) {
    const id = getB(Math.floor(ox + dx * t), Math.floor(oy + dy * t), Math.floor(oz + dz * t));
    if (id && !isWater(id)) return t;
  }
  return max;
}
