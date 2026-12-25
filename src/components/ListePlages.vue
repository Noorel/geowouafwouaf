<script setup lang="ts">
import { ref } from 'vue'
import type Feature from 'ol/Feature'
import { STATUTS } from '../affichage'
import { pourcent, type Bilan } from '../ouverture'
import type { Resultat } from '../regles'

export interface Entree {
  cle: string
  nom: string
  detail: string
  /** Statut au moment choisi. */
  statut: Resultat
  libelle: string
  bilan?: Bilan
  /** Classement de l'été : heures d'ouverture au chien et commerces, à la place du statut. */
  ete?: string
  commerces?: string
  doute?: string
  /** Vrai si la règle ne vient pas d'un texte officiel. */
  aConfirmer: boolean
  plages: Feature[]
}
defineProps<{ entrees: Entree[] }>()
const emit = defineEmits<{ choisir: [fs: Feature[]]; survoler: [fs: Feature[]] }>()

const LOT = 25
const visibles = ref(LOT)
</script>

<template>
  <ol>
    <li v-for="(e, i) in entrees.slice(0, visibles)" :key="e.cle">
      <button
        type="button"
        @click="emit('choisir', e.plages)"
        @pointerenter="emit('survoler', e.plages)"
        @pointerleave="emit('survoler', [])"
        @focus="emit('survoler', e.plages)"
        @blur="emit('survoler', [])"
      >
        <span class="nom">{{ e.ete ? `${i + 1}. ` : '' }}{{ e.nom }}</span>
        <span v-if="e.bilan" class="discret detail">
          {{ e.detail }}{{ e.aConfirmer ? ', à confirmer' : '' }}
        </span>
        <template v-if="e.ete">
          <span class="discret detail">{{ e.detail }}</span>
          <span class="detail ete">{{ e.ete }}</span>
          <span class="discret detail">{{ e.commerces }}</span>
          <span v-if="e.doute" class="detail ete">{{ e.doute }}</span>
        </template>
        <span v-if="!e.ete" class="statut" :style="{ '--teinte': STATUTS[e.statut].couleur }">
          {{ e.libelle }}
        </span>
        <span v-if="!e.bilan && !e.ete" class="discret">
          {{ e.detail }}{{ e.aConfirmer ? ', à confirmer' : '' }}
        </span>
        <template v-if="e.bilan">
          <span class="discret part">
            ouvert {{ pourcent(e.bilan.ouvert) }}
            <template v-if="e.bilan.partiel">, en partie {{ pourcent(e.bilan.partiel) }}</template>
          </span>
          <span class="barre" aria-hidden="true">
            <i
              v-for="[r, part] in e.bilan.parts"
              :key="r"
              :style="{ flexGrow: part, background: STATUTS[r].couleur }"
            ></i>
          </span>
        </template>
      </button>
    </li>
  </ol>
  <button v-if="entrees.length > visibles" type="button" class="suite" @click="visibles += LOT">
    Afficher la suite ({{ entrees.length - visibles }})
  </button>
</template>

<style scoped>
ol {
  margin: 0 -0.5rem;
  padding: 0;
  list-style: none;
}
li + li {
  border-top: 1px solid var(--trait);
}
li button {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.1rem 0.6rem;
  width: 100%;
  border: 0;
  border-radius: 8px;
  padding: 0.6rem 0.5rem;
  background: none;
  text-align: left;
}
li button:hover {
  background: var(--creux);
}
li button:focus-visible {
  outline-offset: -3px;
}
.nom,
.detail {
  flex: 1 0 100%;
}
.ete {
  font-size: 0.875rem;
}
.nom {
  font-weight: 650;
}
.statut {
  flex: 1 0 auto;
}
.statut {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.875rem;
}
.statut::before {
  content: '';
  width: 0.8rem;
  height: 0.8rem;
  border-radius: 4px;
  background: var(--teinte);
}
.barre {
  display: flex;
  flex-basis: 100%;
  gap: 1px;
  height: 6px;
  margin-top: 0.25rem;
  overflow: hidden;
  border-radius: 6px;
}
.barre i {
  flex-basis: 0;
}
.suite {
  width: 100%;
  min-height: 2.5rem;
  border: 0;
  border-radius: 10px;
  background: var(--creux);
  color: var(--vert);
  font-weight: 600;
}
</style>
