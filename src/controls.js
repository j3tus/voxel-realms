// Custom dropdowns and colour pickers, so no part of the game shows the browser's own widgets (checkboxes and sliders are
// restyled in CSS). The real <select> / <input type=color> stays in the page as the source of truth: code keeps reading .value
// and listening for input / change exactly as before.
let openPop = null;
const closePop = focus => { if (!openPop) return; const { pop, btn, off } = openPop; openPop = null; off(); btn.setAttribute('aria-expanded', 'false'); btn.classList.remove('open'); pop.classList.add('out'); setTimeout(() => pop.remove(), 140); if (focus) btn.focus(); };

function popup(btn, pop) {
  closePop(false); document.body.append(pop);
  const r = btn.getBoundingClientRect(), h = pop.offsetHeight, up = r.bottom + 6 + h > innerHeight - 10 && r.top - 6 - h > 0;
  pop.style.top = (up ? r.top - 6 - h : Math.min(r.bottom + 6, Math.max(8, innerHeight - h - 8))) + 'px';
  pop.style.left = Math.max(8, Math.min(r.left, innerWidth - pop.offsetWidth - 8)) + 'px';
  pop.classList.toggle("above", up);
  const press = e => { if (!pop.contains(e.target) && !btn.contains(e.target)) closePop(false); };
  const scroll = e => { if (!pop.contains(e.target)) closePop(false); };
  const esc = e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); closePop(true); } };
  const resize = () => closePop(false);
  addEventListener('pointerdown', press, true); addEventListener('scroll', scroll, true); addEventListener('keydown', esc, true); addEventListener('resize', resize);
  openPop = { pop, btn, off: () => { removeEventListener('pointerdown', press, true); removeEventListener('scroll', scroll, true); removeEventListener('keydown', esc, true); removeEventListener('resize', resize); } };
  btn.setAttribute('aria-expanded', 'true'); btn.classList.add('open');
}

const emit = el => { el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); };
// keep the button in step when code assigns .value
function follow(el, paint) {
  const d = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value');
  Object.defineProperty(el, 'value', { configurable: true, get: () => d.get.call(el), set: v => { d.set.call(el, v); paint(); } });
  el.addEventListener('change', paint); paint();
}
const labelFor = el => el.getAttribute('aria-label') || el.closest('.row')?.querySelector('span')?.textContent || '';
const stand = (el, btn) => { el.classList.add('native-hidden'); el.tabIndex = -1; el.setAttribute('aria-hidden', 'true'); btn.type = 'button'; btn.setAttribute('aria-label', labelFor(el)); btn.setAttribute('aria-expanded', 'false'); el.after(btn); };

function dropdown(sel) {
  const btn = document.createElement('button'), text = document.createElement('span'); btn.className = 'dd'; btn.append(text); btn.setAttribute('role', 'combobox'); btn.setAttribute('aria-haspopup', 'listbox'); btn.dataset.for = sel.id;
  stand(sel, btn);
  follow(sel, () => { text.textContent = sel.selectedOptions[0]?.textContent || ''; });
  let typed = '', typedT = 0;
  const open = () => {
    const list = document.createElement('ul'); list.className = 'dd-pop'; list.setAttribute('role', 'listbox'); let at = Math.max(0, sel.selectedIndex);
    const items = [...sel.options].map((o, i) => { const li = document.createElement('li'); li.textContent = o.textContent; li.setAttribute('role', 'option'); li.setAttribute('aria-selected', String(i === sel.selectedIndex)); li.style.setProperty('--i', Math.min(i, 10)); li.onpointerenter = () => mark(i); li.onclick = () => pick(i); list.append(li); return li; });
    const mark = i => { at = Math.max(0, Math.min(items.length - 1, i)); items.forEach((x, k) => x.classList.toggle('on', k === at)); items[at]?.scrollIntoView({ block: 'nearest' }); };
    const pick = i => { closePop(true); if (i !== sel.selectedIndex) { sel.value = sel.options[i].value; emit(sel); } };
    popup(btn, list); mark(at); openPop.key = k => {
      if (k === 'ArrowDown') mark(at + 1); else if (k === 'ArrowUp') mark(at - 1); else if (k === 'Home') mark(0); else if (k === 'End') mark(items.length - 1);
      else if (k === 'Enter' || k === ' ') pick(at);
      else if (k.length === 1) { clearTimeout(typedT); typed += k.toLowerCase(); typedT = setTimeout(() => { typed = ''; }, 600); const i = items.findIndex(x => x.textContent.toLowerCase().startsWith(typed)); if (i >= 0) mark(i); }
      else return false;
      return true;
    };
  };
  btn.onclick = () => openPop?.btn === btn ? closePop(false) : open();
  btn.onkeydown = e => {
    e.stopPropagation(); // game shortcuts must not fire while choosing
    if (openPop?.btn !== btn) { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); open(); } return; }
    if (e.key === 'Tab') closePop(false); else if (openPop.key(e.key)) e.preventDefault();
  };
}

const SWATCHES = ['#e11d48', '#f97316', '#facc15', '#22c55e', '#14b8a6', '#0ea5e9', '#3b82f6', '#6366f1', '#a855f7', '#ec4899', '#f8fafc', '#94a3b8', '#475569', '#1f2937', '#7c4a2d', '#a16207', '#f5d0b0', '#e0ac7e', '#c68642', '#8d5524', '#5c3317', '#2b1a10', '#d9b26f', '#8b1e1e'];
function colour(input) {
  const btn = document.createElement('button'), chip = document.createElement('i'), text = document.createElement('span'); btn.className = 'clr'; btn.append(chip, text); btn.dataset.for = input.id;
  stand(input, btn);
  follow(input, () => { chip.style.background = input.value; text.textContent = input.value.toUpperCase(); });
  btn.onkeydown = e => e.stopPropagation();
  btn.onclick = () => {
    if (openPop?.btn === btn) return closePop(false);
    const pop = document.createElement('div'); pop.className = 'clr-pop'; pop.setAttribute('role', 'dialog'); pop.setAttribute('aria-label', labelFor(input) + ' colour');
    const grid = document.createElement('div'), hex = document.createElement('input'); hex.className = 'clr-hex'; hex.maxLength = 7; hex.value = input.value; hex.spellcheck = false; hex.setAttribute('aria-label', 'Hex colour');
    const set = c => { input.value = c; emit(input); hex.value = c; for (const s of grid.children) s.classList.toggle('on', s.dataset.c === c); };
    for (const c of SWATCHES) { const s = document.createElement('button'); s.type = 'button'; s.dataset.c = c; s.style.background = c; s.style.setProperty('--i', grid.children.length); s.setAttribute('aria-label', c); s.classList.toggle('on', c === input.value); s.onclick = () => set(c); grid.append(s); }
    hex.oninput = () => { const v = hex.value.trim().replace(/^#?/, '#').toLowerCase(); if (/^#[0-9a-f]{6}$/.test(v)) set(v); };
    hex.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') closePop(true); };
    pop.append(grid, hex); popup(btn, pop);
  };
}

/** Restyle every select and colour input under root, including ones added later (settings are rebuilt on reset). */
export function customControls(root = document.body) {
  const scan = n => { if (n.nodeType !== 1) return; for (const el of [n, ...n.querySelectorAll('select, input[type=color]')]) { if (el.dataset.custom || !el.matches('select, input[type=color]')) continue; el.dataset.custom = '1'; if (el.tagName === 'SELECT') dropdown(el); else colour(el); } };
  scan(root);
  new MutationObserver(ms => { for (const m of ms) for (const n of m.addedNodes) scan(n); if (openPop && !openPop.btn.isConnected) closePop(false); }).observe(root, { childList: true, subtree: true });
}
