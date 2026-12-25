<script setup lang="ts">
import type Feature from 'ol/Feature'
import { direCommerces, type Classee } from '../ete'
import IconeChevron from './IconeChevron.vue'

export interface PlageClassee {
  plage: Feature
  nom: string
  /** Heures d'été. */
  ete: string
  classee: Classee
}
export interface Ville {
  insee: string
  nom: string
  /** La plus proche des commerces d'abord. */
  plages: PlageClassee[]
}
defineProps<{ villes: Ville[] }>()
/** Ville dépliée, gardée par le parent : au retour d'une fiche, on la retrouve ouverte. */
const ouverte = defineModel<string>('ouverte', { required: true })
const emit = defineEmits<{
  deplier: [v: Ville]
  choisir: [f: Feature]
  survoler: [fs: Feature[]]
}>()

function basculer(v: Ville) {
  const ouvrir = ouverte.value !== v.insee
  // Le modèle ne change qu'au rendu du parent : ne pas le relire ici.
  ouverte.value = ouvrir ? v.insee : ''
  if (ouvrir) emit('deplier', v)
}
</script>

<template>
  <ol>
    <li v-for="(v, i) in villes" :key="v.insee">
      <button type="button" class="ville" :aria-expanded="ouverte === v.insee" @click="basculer(v)">
        <span>
          <strong>{{ i + 1 }}. {{ v.nom }}</strong>
          <span class="discret">
            {{ v.plages.length > 1 ? `${v.plages.length} plages` : v.plages[0]!.nom }}
          </span>
          <span class="discret">{{ direCommerces(v.plages[0]!.classee) }}</span>
        </span>
        <IconeChevron :haut="ouverte === v.insee" />
      </button>
      <ul v-if="ouverte === v.insee" :aria-label="`Plages : ${v.nom}`">
        <li v-for="p in v.plages" :key="p.classee.id">
          <button
            type="button"
            @click="emit('choisir', p.plage)"
            @pointerenter="emit('survoler', [p.plage])"
            @pointerleave="emit('survoler', [])"
            @focus="emit('survoler', [p.plage])"
            @blur="emit('survoler', [])"
          >
            <strong>{{ p.nom }}</strong>
            <span v-if="p.classee.zone" class="discret">{{ p.classee.zone }}</span>
            <span>{{ p.ete }}</span>
            <span class="discret">{{ direCommerces(p.classee) }}</span>
            <span v-if="p.classee.doute">{{ p.classee.doute }}</span>
          </button>
        </li>
      </ul>
    </li>
  </ol>
</template>

<style scoped>
ol {
  margin: 0 -0.5rem;
  padding: 0;
  list-style: none;
}
ol > li + li {
  border-top: 1px solid var(--trait);
}
button {
  display: grid;
  gap: 0.1rem;
  width: 100%;
  border: 0;
  border-radius: 8px;
  padding: 0.6rem 0.5rem;
  background: none;
  font-size: 0.875rem;
  text-align: left;
}
button:hover {
  background: var(--creux);
}
button:focus-visible {
  outline-offset: -3px;
}
.ville {
  grid-template-columns: 1fr auto;
  align-items: center;
  gap: 0.6rem;
}
.ville > span {
  display: grid;
  gap: 0.1rem;
}
.ville strong {
  font-size: 1rem;
}
strong {
  font-weight: 650;
}
ul {
  margin: 0 0.5rem 0.6rem;
  border-left: 3px solid var(--sable);
  padding-left: 0.4rem;
}
</style>
