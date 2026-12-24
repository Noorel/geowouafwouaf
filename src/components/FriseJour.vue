<script setup lang="ts">
import { computed } from 'vue'
import { heure, STATUTS } from '../affichage'
import type { Tranche } from '../horaires'

const props = defineProps<{
  tranches: Tranche[]
  /** Heure à repérer sur la frise. */
  repere?: string
}>()

const part = (h: string) => {
  const [hh, mm] = h.split(':').map(Number)
  return ((hh! * 60 + mm!) / 1440) * 100
}
const bornes = computed(() => ['00:00', ...props.tranches.map((t) => t.a)])
</script>

<template>
  <!-- Les mêmes horaires sont toujours écrits en toutes lettres à côté. -->
  <div class="frise" aria-hidden="true">
    <div class="barre">
      <span
        v-for="t in tranches"
        :key="t.de"
        :style="{ width: `${part(t.a) - part(t.de)}%`, background: STATUTS[t.resultat].couleur }"
      ></span>
      <b v-if="repere" :style="{ left: `${part(repere)}%` }"></b>
    </div>
    <div class="graduations">
      <span v-for="h in bornes" :key="h" :style="{ left: `${part(h)}%` }">{{ heure(h) }}</span>
    </div>
  </div>
</template>

<style scoped>
.barre {
  position: relative;
  display: flex;
  gap: 2px;
  height: 1.5rem;
}
.barre span:first-child {
  border-radius: 8px 0 0 8px;
}
.barre span:last-of-type {
  border-radius: 0 8px 8px 0;
}
.barre span:only-of-type {
  border-radius: 8px;
}
b {
  position: absolute;
  inset-block: -4px;
  width: 4px;
  margin-left: -2px;
  border-radius: 4px;
  background: var(--encre);
  box-shadow: 0 0 0 2px #fff;
}
.graduations {
  position: relative;
  height: 1.25rem;
  margin-top: 0.2rem;
  color: var(--discret);
  font-size: 0.75rem;
  font-variant-numeric: tabular-nums;
}
.graduations span {
  position: absolute;
  white-space: nowrap;
  transform: translateX(-50%);
}
.graduations span:first-child {
  transform: none;
}
.graduations span:last-child {
  transform: translateX(-100%);
}
</style>
