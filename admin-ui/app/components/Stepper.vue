<script setup>
// Number field with its own − / + buttons (the browser's spinner is hidden everywhere).
const props = defineProps({ modelValue: { type: [Number, String], default: '' }, min: { type: Number, default: -Infinity }, max: { type: Number, default: Infinity }, label: { type: String, default: '' }, placeholder: { type: String, default: '' }, width: { type: String, default: '100%' } })
const emit = defineEmits(['update:modelValue'])
const input = ref(null)
const set = v => emit('update:modelValue', v)
const step = d => set(Math.max(props.min, Math.min(props.max, (Number(props.modelValue) || 0) + d)))
const typed = e => set(e.target.value === '' ? '' : Number(e.target.value))
defineExpose({ focus: () => input.value?.focus() })
</script>
<template>
  <div class="st" :style="{ width }">
    <button type="button" tabindex="-1" :disabled="Number(modelValue) <= min" :aria-label="`Less ${label}`" @click="step(-1)">−</button>
    <input ref="input" type="number" inputmode="numeric" :value="modelValue" :min="min === -Infinity ? undefined : min" :max="max === Infinity ? undefined : max" :aria-label="label || undefined" :placeholder="placeholder" autocomplete="off" @input="typed">
    <button type="button" tabindex="-1" :disabled="Number(modelValue) >= max" :aria-label="`More ${label}`" @click="step(1)">+</button>
  </div>
</template>
<style scoped>
.st { display: inline-flex; align-items: center; height: 42px; min-width: 0; border-radius: 10px; background: var(--bg); border: 1px solid var(--line2); overflow: hidden; transition: border-color .15s, box-shadow .15s }
.st:focus-within { border-color: rgba(198, 243, 107, .6); box-shadow: 0 0 0 4px rgba(198, 243, 107, .12) }
.st input { flex: 1; min-width: 0; width: 100%; height: 100%; border: 0; background: none; outline: none; text-align: center; font-variant-numeric: tabular-nums; color: var(--txt) }
.st button { flex: none; width: 34px; height: 100%; border: 0; background: rgba(255, 255, 255, .04); color: var(--mut); font-size: 17px; transition: background .15s, color .15s }
.st button:hover:not(:disabled) { background: rgba(198, 243, 107, .14); color: var(--acc) }
.st button:active:not(:disabled) { background: rgba(198, 243, 107, .25) }
.st button:disabled { opacity: .35; cursor: default }
@media (pointer: coarse) { .st { min-height: 44px } .st button { width: 44px } }
</style>
