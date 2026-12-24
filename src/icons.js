// The game's own icon set: one 24px pixel grid, shared by the menus, the HUD and the lobby portal signs.
// Each entry is a list of paths; `s` paths are stroked (2px), `f` paths are filled.
export const PATHS = {
  play: { f: 'M7 4l13 8-13 8z' },
  gear: { s: 'M9 3h6v3h3v3h3v6h-3v3h-3v3H9v-3H6v-3H3V9h3V6h3zM10 10h4v4h-4z' },
  help: { f: 'M7 4h10v3h3v6h-3v3h-3v-4h3V7h-10v3H4V7h3zM10 18h4v4h-4z' },
  music: { f: 'M9 4h11v12h-2v4h-5v-4h5V8H11v12H4v-4h5z' },
  news: { s: 'M5 3h14v18H5zM8 8h8M8 12h8M8 16h4' },
  home: { s: 'M3 11l9-8 9 8M6 10v10h12V10' },
  exit: { s: 'M10 4H4v16h6M14 8l5 4-5 4M19 12H9' },
  pick: { f: 'M4 5h6v2h4v2h3v3h2v4h2v-6h-2V7h-3V5h-4V3H4zM13 9l2 2-10 10-2-2z' },
  sword: { f: 'M15 3h6v6l-8 8-2-2-3 3 1 1-2 2-4-4 2-2 1 1 3-3-2-2z' },
  flag: { f: 'M5 2h2v20H5zM8 4h11l-3 4 3 4H8z' },
  tower: { f: 'M5 3h3v3h2V3h4v3h2V3h3v7h-2v11h-4v-6h-2v6H7V10H5z' },
  ghost: { f: 'M7 3h10v2h2v2h1v14h-3v-3h-2v3h-4v-3h-2v3H4V7h1V5h2zM8 9v3h2V9zM14 9v3h2V9z' },
  bolt: { f: 'M13 2L4 14h7l-1 8 10-13h-7z' },
  chest: { s: 'M3 9l3-5h12l3 5v11H3zM3 11h18M10 9h4v5h-4z' },
  globe: { s: 'M12 2l9 5v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10' },
  heart: { f: 'M4 5h5v2h2v2h2V7h2V5h5v2h2v6h-2v2h-2v2h-2v2h-2v2h-2v-2H8v-2H6v-2H4v-2H2V7h2z' },
};
export function svgIcon(name) {
  const p = PATHS[name] || PATHS.globe;
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${p.f ? `<path class="f" fill-rule="evenodd" d="${p.f}"/>` : ''}${p.s ? `<path class="s" d="${p.s}"/>` : ''}</svg>`;
}
// draw an icon onto a 2d canvas, centred on (x, y)
export function drawIcon(g, name, x, y, size, color) {
  const p = PATHS[name] || PATHS.globe;
  g.save(); g.translate(x - size / 2, y - size / 2); g.scale(size / 24, size / 24);
  if (p.f) { g.fillStyle = color; g.fill(new Path2D(p.f), 'evenodd'); }
  if (p.s) { g.strokeStyle = color; g.lineWidth = 2; g.lineJoin = 'round'; g.stroke(new Path2D(p.s)); }
  g.restore();
}
