// Flowing water: source = WATER (id 7, level 8); flow ids FLOW0+L for levels 1..7. Pure JS, shared by server and offline client.
import { B, CH } from './blocks.js';
const PUMP = B.PUMP; // see Fluid.pumpStep
export const FLOW0 = 32; // id 33..39 = level 1..7
export const isWater = id => id === B.WATER || (id > FLOW0 && id <= FLOW0 + 7);
export const waterLevel = id => id === B.WATER ? 8 : id > FLOW0 && id <= FLOW0 + 7 ? id - FLOW0 : 0;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const key = (x, y, z) => x + ',' + y + ',' + z;

export class Fluid {
  /** get(x,y,z)->id, set(x,y,z,id) applies a change (and must persist/broadcast it). */
  constructor(get, set) { this.get = get; this.set = set; this.active = new Map(); this.pumps = new Map(); }
  /** Call whenever a block changes. */
  poke(x, y, z) {
    { const k = key(x, y, z); if (this.get(x, y, z) === PUMP) { if (!this.pumps.has(k)) this.pumps.set(k, { x, y, z, idle: 0 }); } else if (this.pumps.size && this.pumps.has(k)) this.pumps.delete(k); } // pumps register themselves when placed and unregister when broken
    for (const [dx, dy, dz] of [[0, 0, 0], [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) {
      const yy = y + dy; if (yy >= 0 && yy < CH) this.active.set(key(x + dx, yy, z + dz), [x + dx, yy, z + dz]);
    }
  }
  /** Process up to `budget` active cells; returns number processed. */
  step(budget = 300) {
    const cur = [...this.active.values()].slice(0, budget);
    for (const c of cur) this.active.delete(key(c[0], c[1], c[2]));
    for (const [x, y, z] of cur) this.cell(x, y, z);
    return cur.length;
  }
  /**
   * Water Pump: every pump pulse (call about twice a second) each pump turns up to `rate` reachable air cells into water SOURCE blocks, lowest cells first, so a
   * basin fills from the bottom up. It only fills cells at or below the pump's own height, within `radius` blocks horizontally and `depth` below, and only
   * cells connected to the pump through air or water (walls and floors hold it in). At most `maxPumps` pumps run per world. Returns blocks placed.
   */
  pumpStep(rate = 48, radius = 16, depth = 14, maxPumps = 8) {
    let placed = 0, n = 0; const N6 = [[1, 0, 0], [-1, 0, 0], [0, 0, 1], [0, 0, -1], [0, -1, 0], [0, 1, 0]];
    for (const p of this.pumps.values()) {
      if (++n > maxPumps) break; if (p.idle > 0) { p.idle--; continue; }
      const seen = new Set([key(p.x, p.y, p.z)]), q = [[p.x, p.y, p.z]], cand = []; let qi = 0;
      while (qi < q.length && q.length < 24000) {
        const [x, y, z] = q[qi++];
        for (const [dx, dy, dz] of N6) {
          const nx = x + dx, ny = y + dy, nz = z + dz; if (ny < 0 || ny > p.y || ny < p.y - depth || Math.abs(nx - p.x) > radius || Math.abs(nz - p.z) > radius) continue;
          const k = key(nx, ny, nz); if (seen.has(k)) continue; seen.add(k); const id = this.get(nx, ny, nz); if (id !== 0 && !isWater(id)) continue;
          q.push([nx, ny, nz]); if (id !== B.WATER) cand.push([nx, ny, nz]); // air or flowing water becomes a source
        }
      }
      if (!cand.length) { p.idle = 6; continue; } // nothing left to fill: check again in ~3 s
      cand.sort((a, b) => a[1] - b[1] || (Math.abs(a[0] - p.x) + Math.abs(a[2] - p.z)) - (Math.abs(b[0] - p.x) + Math.abs(b[2] - p.z)));
      for (const [x, y, z] of cand.slice(0, rate)) { this.set(x, y, z, B.WATER); this.poke(x, y, z); placed++; }
    }
    return placed;
  }
  fillable(id) { return id === 0 || (id > FLOW0 && id <= FLOW0 + 7); }
  put(x, y, z, L) { // spread level L into a fillable cell if it raises it
    if (y < 0 || y >= CH) return; const id = this.get(x, y, z);
    if (!(id === 0 || (waterLevel(id) && id !== B.WATER && waterLevel(id) < L))) return;
    this.set(x, y, z, FLOW0 + L); this.poke(x, y, z);
  }
  cell(x, y, z) {
    const id = this.get(x, y, z), L = waterLevel(id);
    if (L && id !== B.WATER) { // flowing cell: recompute support, retract if unsupported
      const above = isWater(this.get(x, y + 1, z));
      let want = above ? 7 : 0;
      if (!above) for (const [dx, dz] of DIRS) {
        const n = this.get(x + dx, y, z + dz), nl = waterLevel(n);
        if (nl && isWater(this.get(x + dx, y - 1, z + dz)) === false || nl === 8) want = Math.max(want, nl - 1);
        else if (nl && !this.fillable(this.get(x + dx, y - 1, z + dz))) want = Math.max(want, nl - 1);
      }
      if (want <= 0) { this.set(x, y, z, 0); this.poke(x, y, z); return; }
      if (want !== L) { this.set(x, y, z, FLOW0 + want); this.poke(x, y, z); return; }
    } else if (!L) return;
    const cl = waterLevel(this.get(x, y, z)); if (!cl) return;
    const below = this.get(x, y - 1, z);
    if (y > 0 && this.fillable(below) && below !== B.WATER) { this.put(x, y - 1, z, 7); return; }
    if (cl > 1 && y > 0 && !this.fillable(below) || (cl > 1 && isWater(below))) {
      if (this.fillable(below)) return;
      for (const [dx, dz] of DIRS) this.put(x + dx, y, z + dz, cl - 1);
    }
  }
}
