// The title screen stage: a floating island built from the game's own blocks, with characters, mobs and two lobby
// portals on it. It only exists while the menu is up; nothing here touches the saved world.
import { TILES } from '../shared/blocks.js';
import { createLobby } from './lobby.js';

const GRASS = 1, DIRT = 2, STONE = 3, SAND = 4, LOG = 5, LEAVES = 6, PLANKS = 8, OBSIDIAN = 25, GLOW = 28, GOLD = 29, DIAMOND = 30, WATER = 7;

export function createShowcase({ THREE, scene, tileTex, makeAvatar, buildMob, animateRig, disposeObj }) {
  let root = null, lobby = null, actors = [], mats = [], geo = null;

  function layout() { // [x, y, z, id]; y = 0 is the grass surface layer, x right, z away from the camera
    const out = new Map(), put = (x, y, z, id) => out.set(x + ',' + y + ',' + z, [x, y, z, id]);
    for (let x = -10; x <= 10; x++) for (let z = -5; z <= 8; z++) {
      const d = Math.hypot(x / 9.6, (z - 1.5) / 6.4); if (d > 1) continue;
      const depth = Math.max(1, Math.round((1 - d) * 7 + ((x * 7 + z * 13) & 3) * .45));
      const pond = z <= -1 && z >= -2 && x >= 4 && x <= 6;
      put(x, 0, z, pond ? WATER : (x >= 3 && x <= 7 && z >= -3 && z <= 0) ? SAND : GRASS);
      for (let k = 1; k <= depth; k++) put(x, -k, z, k < 3 ? DIRT : STONE);
    }
    const tree = (x, z, h) => { for (let y = 1; y <= h; y++) put(x, y, z, LOG); for (let a = -2; a <= 2; a++) for (let b = -2; b <= 2; b++) for (let c = 0; c < 3; c++) if (Math.abs(a) + Math.abs(b) + c * 1.4 < 3.9 && !(a === 0 && b === 0 && c === 0)) put(x + a, h + c, z + b, LEAVES); };
    tree(-7, 3, 4); tree(7, 4, 5);
    for (const s of [-1, 1]) { // portal frames
      const px = s * 3.5; for (let y = 1; y <= 4; y++) { put(px - 2, y, 5, OBSIDIAN); put(px + 2, y, 5, OBSIDIAN); }
      for (let x = -2; x <= 2; x++) put(px + x, 5, 5, OBSIDIAN);
    }
    for (const x of [-6, 6]) { put(x, 1, -1, PLANKS); put(x, 2, -1, GLOW); }
    put(0, 1, 5, GOLD); put(0, 2, 5, DIAMOND); put(-1, 1, 5, GOLD);
    return [...out.values()];
  }

  function build(skin, baseY, cx, cz) {
    root = new THREE.Group(); root.position.set(cx, baseY, cz); scene.add(root);
    const by = new Map(); for (const b of visible(layout())) { if (!by.has(b[3])) by.set(b[3], []); by.get(b[3]).push(b); }
    geo = new THREE.BoxGeometry(1, 1, 1); const m4 = new THREE.Matrix4();
    for (const [id, list] of by) {
      const [side, top, bot] = TILES[id], mk = t => { const m = new THREE.MeshStandardMaterial({ map: tileTex(t), roughness: .9, fog: false, ...(id === GLOW ? { emissive: 0xffffff, emissiveMap: tileTex(t), emissiveIntensity: .8 } : {}), ...(id === WATER ? { transparent: true, opacity: .82, roughness: .25 } : {}) }); mats.push(m); return m; };
      const s = mk(side), mesh = new THREE.InstancedMesh(geo, [s, s, mk(top), mk(bot), s, s], list.length);
      list.forEach(([x, y, z], i) => mesh.setMatrixAt(i, m4.makeTranslation(x, y - .5, -z))); // +z of the layout is away from the camera
      mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false; root.add(mesh);
    }
    const add = (g, x, z, ry) => { g.position.set(x, 0, -z); g.rotation.y = ry; root.add(g); return g; };
    const hero = add(makeAvatar('', 0, skin, true), 0, 0, 0); hero.scale.setScalar(1.18);
    const pals = [
      add(makeAvatar('', 0, { shirt: '#c0263f', pants: '#2b2f3a', skin: '#c68e63', hair: '#1c1410' }, true), -2.2, 1, .35),
      add(makeAvatar('', 0, { shirt: '#7aa83a', pants: '#4a3a2a', skin: '#f1c9a5', hair: '#b5562a' }, true), 2.2, 1, -.35),
    ];
    const pig = add(buildMob('pig'), -4.3, -1.4, .9), villager = add(buildMob('villager'), 3.9, .4, -.6);
    actors = [{ g: hero, wave: true }, ...pals.map(g => ({ g })), { g: villager }, { g: pig, pig: true }];
    for (const x of [-3.5, 3.5]) { const m = new THREE.MeshBasicMaterial({ color: x < 0 ? 0x123018 : 0x10233d }); mats.push(m); const back = new THREE.Mesh(geo, m); back.scale.set(3, 4, .2); back.position.set(x, 2, -5.3); root.add(back); } // dark backing so the vortex reads against a bright sky
    lobby = createLobby({ THREE, scene: root });
    lobby.handle({ portals: [['survival', -3.5], ['ctf', 3.5]].map(([mode, x], s) => ({ s, mode, x, y: 2, z: -5, ax: 'x', name: '', n: 0, b: 0, max: 1, st: '', t: 0, bare: true })) });
  }

  // only blocks with an open face are worth drawing
  const visible = list => { const solid = new Set(list.filter(b => b[3] !== WATER && b[3] !== LEAVES).map(b => b[0] + ',' + b[1] + ',' + b[2])); return list.filter(([x, y, z]) => ![[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]].every(([a, b, c]) => solid.has((x + a) + ',' + (y + b) + ',' + (z + c)))); };

  return {
    get active() { return !!root; },
    // returns the camera position and the point to look at
    frame({ skin, baseY, x, z, t, dt, aspect }) {
      if (!root) build(skin, baseY, x, z);
      for (const a of actors) {
        if (a.pig) { a.g.head.rotation.x = Math.max(0, Math.sin(t * 1.3)) * .5; continue; }
        a.g.state = 0; animateRig(a.g, 0, dt, t + a.g.position.x);
        if (a.wave) { a.g.rig.armR.rotation.x = 0; a.g.rig.armR.rotation.z = 2.5 + Math.sin(t * 5) * .28; }
      }
      lobby.frame(t, dt);
      const tall = Math.min(1, Math.max(0, (1.45 - aspect) / .95)), sway = Math.sin(t * .14) * .2, d = 13.5 + 8.5 * tall; // narrow screens: step back a little and widen the lens, not far enough to meet the fog
      return { pos: [x + Math.sin(sway) * d, baseY + 3.6 + (d - 13.5) * .2, z + Math.cos(sway) * d], look: [x, baseY + .2, z - 1.5], fov: 50 + 14 * tall };
    },
    clear() {
      if (!root) return;
      lobby.clear(); for (const a of actors) { root.remove(a.g); disposeObj(a.g); }
      scene.remove(root); for (const m of mats) m.dispose(); geo.dispose(); root = null; lobby = null; actors = []; mats = [];
    },
  };
}
