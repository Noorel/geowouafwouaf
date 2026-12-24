<script setup lang="ts">
import { computed } from 'vue'
import type { Source } from '../regles'

const props = defineProps<{ source: Source }>()

const TYPES: Record<Source['type'], string> = {
  arrete: 'Arrêté',
  mairie: 'Mairie',
  prefecture: 'Préfecture',
  'office-tourisme': 'Office de tourisme',
  autre: 'Autre source',
}

/** « 2026-06-03 » → « 03/06/2026 », « 2026-06 » → « 06/2026 » */
const date = (d: string) => d.split('-').reverse().join('/')
const site = computed(() => new URL(props.source.url).hostname)
</script>

<template>
  <a class="source" :href="source.url" target="_blank" rel="noopener noreferrer">
    <strong>{{ TYPES[source.type] }}</strong>
    {{ source.date ? date(source.date) : 'sans date' }}, {{ site }}
    <span v-if="source.extrait">« {{ source.extrait }} »</span>
  </a>
</template>

<style scoped>
.source {
  display: block;
  margin-top: 0.4rem;
  border-radius: 10px;
  padding: 0.5rem 0.7rem;
  background: #edf2f9;
  font-size: 0.85rem;
  text-decoration: none;
  overflow-wrap: anywhere;
}
.source:hover {
  text-decoration: underline;
}
.source span {
  display: block;
  color: var(--discret);
}
</style>
