// /api/info comes from whatever server the list points at, and parts of it end up in markup: coerce every field to the type the UI expects.
const str = (v, max = 120) => typeof v === 'string' ? v.slice(0, max) : '';
const count = v => typeof v === 'number' && v > 0 && v < 1e6 ? Math.floor(v) : 0;

export function cleanServerInfo(j) {
  if (!j || typeof j !== 'object') return null;
  return {
    ...j,
    name: str(j.name, 60), motd: str(j.motd, 200), version: str(j.version, 20), maintenance: j.maintenance ? str(String(j.maintenance), 200) : '', locked: !!j.locked,
    lan: (Array.isArray(j.lan) ? j.lan : []).slice(0, 8).map(a => str(a, 64)).filter(Boolean),
    worlds: (Array.isArray(j.worlds) ? j.worlds : []).slice(0, 200).filter(w => w && typeof w === 'object').map(w => ({ ...w, id: str(w.id, 40), name: str(w.name, 60), mode: str(w.mode, 20), type: str(w.type, 20), players: count(w.players), max: count(w.max) })),
  };
}
