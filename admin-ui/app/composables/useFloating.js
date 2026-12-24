// A popup fixed beside its anchor and teleported to <body> by the caller: tables and cards clip anything that overflows them.
// Opens downwards, flips up when there is no room, and closes on an outside press, scroll, resize or Escape.
export function useFloating({ align = 'right', match = false } = {}) {
  const open = ref(false), root = ref(null), pop = ref(null), up = ref(false), at = ref({})
  const close = () => { open.value = false }
  const place = () => {
    if (!open.value || !root.value) return
    const b = root.value.getBoundingClientRect(), w = document.documentElement.clientWidth, h = pop.value?.offsetHeight || 0
    up.value = b.bottom + 6 + h > innerHeight - 12 && b.top - 6 - h > 0
    at.value = { top: `${up.value ? b.top - 6 - h : b.bottom + 6}px`, ...(align === 'right' ? { right: `${Math.max(8, w - b.right)}px` } : { left: `${Math.max(8, Math.min(b.left, w - (pop.value?.offsetWidth || 0) - 8))}px` }), ...(match ? { minWidth: `${b.width}px` } : {}) }
  }
  const show = () => { open.value = true; at.value = { visibility: 'hidden', top: '0', left: '0' }; return nextTick(place) }
  const outside = e => open.value && !root.value?.contains(e.target) && !pop.value?.contains(e.target)
  const press = e => { if (outside(e)) close() }
  const esc = e => { if (e.key === 'Escape') close() }
  const moved = e => { if (open.value && !pop.value?.contains(e.target)) close() }
  onMounted(() => { document.addEventListener('pointerdown', press); document.addEventListener('keydown', esc); addEventListener('scroll', moved, true); addEventListener('resize', close) })
  onBeforeUnmount(() => { document.removeEventListener('pointerdown', press); document.removeEventListener('keydown', esc); removeEventListener('scroll', moved, true); removeEventListener('resize', close) })
  return { open, root, pop, up, at, show, close }
}
