<script setup>
// A meter made of blocks: value out of max, drawn as `count` voxels.
const props = defineProps({ value: { type: Number, default: 0 }, max: { type: Number, default: 100 }, count: { type: Number, default: 16 }, color: { type: String, default: '#c6f36b' }, label: { type: String, required: true } })
const lit = computed(() => props.value > 0 ? Math.max(1, Math.min(props.count, Math.round(props.value / (props.max || 1) * props.count))) : 0)
</script>
<template>
  <div class="blocks" role="img" :aria-label="label"><i v-for="n in count" :key="n" :style="n <= lit ? { background: color } : null" /></div>
</template>
<style scoped>
.blocks { display: flex; gap: 3px } .blocks i { flex: 1; height: 16px; border-radius: 3px; background: var(--s3) }
</style>
