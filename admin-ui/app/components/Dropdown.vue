<script setup>
// Custom select. options: strings, numbers or { value, label }. Arrows / Home / End / typing move, Enter picks, Escape closes.
const props = defineProps({ modelValue: { type: [String, Number], default: '' }, options: { type: Array, required: true }, label: { type: String, default: '' }, width: { type: String, default: '100%' }, small: Boolean })
const emit = defineEmits(['update:modelValue', 'change'])
const { open, root, pop, up, at, show, close } = useFloating({ align: 'left', match: true })
const list = computed(() => props.options.map(o => typeof o === 'object' ? o : { value: o, label: String(o) }))
const current = computed(() => list.value.find(o => o.value === props.modelValue))
const at_ = ref(0), id = useId()
let typed = '', typedT = 0
const reveal = () => nextTick(() => pop.value?.children[at_.value]?.scrollIntoView({ block: 'nearest' }))
const openList = () => { at_.value = Math.max(0, list.value.findIndex(o => o.value === props.modelValue)); show().then(reveal) }
const pick = o => { close(); root.value.focus(); if (o.value !== props.modelValue) { emit('update:modelValue', o.value); emit('change', o.value) } }
const move = i => { at_.value = Math.max(0, Math.min(list.value.length - 1, i)); reveal() }
const key = e => {
  const k = e.key
  if (!open.value) { if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(k)) { e.preventDefault(); openList() } return }
  if (k === 'Tab') return close()
  if (k === 'Escape') { e.preventDefault(); e.stopPropagation(); return close() }
  if (k === 'ArrowDown') move(at_.value + 1)
  else if (k === 'ArrowUp') move(at_.value - 1)
  else if (k === 'Home') move(0)
  else if (k === 'End') move(list.value.length - 1)
  else if (k === 'Enter' || k === ' ') { if (list.value[at_.value]) pick(list.value[at_.value]) }
  else if (k.length === 1) { clearTimeout(typedT); typed += k.toLowerCase(); typedT = setTimeout(() => { typed = '' }, 600); const i = list.value.findIndex(o => o.label.toLowerCase().startsWith(typed)); if (i >= 0) move(i) }
  else return
  e.preventDefault()
}
</script>
<template>
  <button ref="root" type="button" class="dd" :class="{ open, small }" :style="{ width }" role="combobox" :aria-label="label || undefined" aria-haspopup="listbox" :aria-expanded="open" :aria-controls="id" @click="open ? close() : openList()" @keydown="key">
    <span class="dd-t">{{ current ? current.label : '—' }}</span><span class="dd-c" aria-hidden="true" />
  </button>
  <Teleport to="body">
    <Transition name="dd">
      <ul v-if="open" :id="id" ref="pop" class="dd-pop" :class="{ above: up }" :style="at" role="listbox">
        <li v-for="(o, i) in list" :key="o.value" role="option" :aria-selected="o.value === modelValue" :class="{ on: i === at_ }" :style="{ '--i': Math.min(i, 10) }" @pointerenter="at_ = i" @pointerdown.prevent @click="pick(o)"><span>{{ o.label }}</span><i v-if="o.value === modelValue" aria-hidden="true" /></li>
      </ul>
    </Transition>
  </Teleport>
</template>
<style scoped>
.dd { display: inline-flex; align-items: center; justify-content: space-between; gap: 10px; height: 42px; max-width: 100%; padding: 0 13px; border-radius: 10px; background: var(--bg); border: 1px solid var(--line2); color: var(--txt); font-size: 13.5px; text-align: left; transition: border-color .15s, box-shadow .15s, background .15s }
.dd:hover { border-color: rgba(255, 255, 255, .24); background: var(--s2) }
.dd.open, .dd:focus-visible { border-color: rgba(198, 243, 107, .6); box-shadow: 0 0 0 4px rgba(198, 243, 107, .12); outline: none }
.dd.small { height: 32px; font-size: 12.5px; padding: 0 10px; border-radius: 9px }
.dd-t { overflow: hidden; text-overflow: ellipsis; white-space: nowrap }
.dd-c { flex: none; width: 7px; height: 7px; border-right: 2px solid var(--mut); border-bottom: 2px solid var(--mut); transform: translateY(-2px) rotate(45deg); transition: transform .2s var(--ease) }
.dd.open .dd-c { transform: translateY(2px) rotate(225deg); border-color: var(--acc) }
.dd-pop { position: fixed; z-index: 120; margin: 0; padding: 6px; list-style: none; max-height: min(320px, calc(100vh - 24px)); max-width: calc(100vw - 16px); overflow: auto; border-radius: 14px; background: var(--s2); border: 1px solid var(--line2); box-shadow: 0 24px 50px -12px rgba(0, 0, 0, .8); transform-origin: top center }
.dd-pop.above { transform-origin: bottom center }
.dd-pop li { display: flex; align-items: center; justify-content: space-between; gap: 16px; padding: 9px 11px; border-radius: 9px; font-size: 13px; white-space: nowrap; cursor: pointer; animation: dd-in .22s var(--ease) both; animation-delay: calc(var(--i) * 14ms) }
.dd-pop li.on { background: rgba(198, 243, 107, .12) }
.dd-pop li[aria-selected="true"] { color: var(--acc); font-weight: 600 }
.dd-pop li i { width: 5px; height: 10px; flex: none; border-right: 2px solid var(--acc); border-bottom: 2px solid var(--acc); transform: translateY(-2px) rotate(45deg) }
@keyframes dd-in { from { opacity: 0; transform: translateY(-4px) } }
.dd-enter-active, .dd-leave-active { transition: opacity .14s, transform .18s var(--ease) } .dd-enter-from, .dd-leave-to { opacity: 0; transform: scaleY(.92) }
@media (pointer: coarse) { .dd, .dd.small { min-height: 44px } .dd-pop li { padding: 13px 12px } }
</style>
