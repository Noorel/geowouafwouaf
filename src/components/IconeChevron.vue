<script setup lang="ts">
defineProps<{ haut?: boolean }>()
</script>

<template>
  <svg viewBox="0 0 24 24" aria-hidden="true" :class="{ haut }"><path d="M5 9l7 7 7-7" /></svg>
</template>

<style scoped>
svg {
  display: block;
  flex: none;
  width: 1.1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.5;
  stroke-linecap: round;
  stroke-linejoin: round;
  transition: rotate 0.2s;
}
.haut {
  rotate: 180deg;
}
</style>
