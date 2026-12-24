<script setup lang="ts">
import { STATUTS } from '../affichage'
import { etroit } from '../ecran'
import type { Filtre } from '../filtre'
import type { Resultat } from '../regles'
import { carreau, SOLS, type Sol } from '../sol'
import IconeChevron from './IconeChevron.vue'

defineProps<{ retenues: number; total: number }>()
const filtre = defineModel<Filtre>({ required: true })
const ouvert = defineModel<boolean>('ouvert', { required: true })

/** La légende sert de filtre : clé, nom, puis couleur du statut ou motif du sol. */
const LEGENDE: Record<string, [Filtre[number], string, string][]> = {
  Règle: Object.entries(STATUTS).map(([k, s]) => [k as Resultat, s.libelle, s.couleur]),
  Sol: Object.entries(SOLS).map(([k, nom]) => [
    k as Sol,
    nom,
    `url(${carreau(k as Sol, '#e9e4d6').toDataURL()})`,
  ]),
}
const cocher = (k: Filtre[number]) =>
  (filtre.value = filtre.value.includes(k)
    ? filtre.value.filter((x) => x !== k)
    : [...filtre.value, k])
const n = (x: number) => x.toLocaleString('fr-FR')
</script>

<template>
  <section class="legende" aria-label="Légende et filtres" @keydown.esc="ouvert = false">
    <button
      type="button"
      class="puce"
      :class="{ active: filtre.length }"
      :aria-expanded="ouvert"
      aria-controls="legende"
      @click="ouvert = !ouvert"
    >
      <span class="nuancier" aria-hidden="true">
        <i v-for="(s, k) in STATUTS" :key="k" :style="{ background: s.couleur }"></i>
      </span>
      {{ etroit ? 'Légende' : 'Légende et filtres' }}
      <span v-if="filtre.length" class="compte">
        {{ filtre.length
        }}<span class="lu">
          filtre{{ filtre.length > 1 ? 's' : '' }} actif{{ filtre.length > 1 ? 's' : '' }}</span
        >
      </span>
      <IconeChevron :haut="ouvert === etroit" />
    </button>
    <div v-show="ouvert" id="legende" class="carton">
      <template v-for="(cles, titre) in LEGENDE" :key="titre">
        <h2>{{ titre }}</h2>
        <ul
          :aria-label="`Filtrer par ${titre.toLowerCase()}`"
          :class="{ filtre: cles.some(([k]) => filtre.includes(k)), sols: titre === 'Sol' }"
        >
          <li v-for="[k, nom, teinte] in cles" :key="k">
            <button
              type="button"
              :aria-pressed="filtre.includes(k)"
              :style="{ '--teinte': teinte }"
              @click="cocher(k)"
            >
              {{ nom }}
            </button>
          </li>
        </ul>
      </template>
      <p v-if="filtre.length" class="bilan">
        {{ n(retenues) }} plages sur {{ n(total) }}
        <button type="button" @click="filtre = []">Tout afficher</button>
      </p>
      <p v-else class="discret bilan">Touchez une règle ou un sol pour filtrer la carte.</p>
    </div>
  </section>
</template>

<style scoped>
/* Au bord de la colonne : le panneau s'ouvre vers le haut, au-dessus de son bouton. */
.legende {
  position: fixed;
  z-index: 1;
  bottom: 1rem;
  /* À droite de la vignette du fond de carte. */
  left: 32rem;
  display: flex;
  flex-direction: column-reverse;
  align-items: flex-start;
  gap: 0.5rem;
  width: 23.5rem;
  pointer-events: none;
}
.puce {
  pointer-events: auto;
}
.carton {
  width: 100%;
  padding: 0.9rem 1rem;
}
.nuancier {
  display: grid;
  grid-template-columns: repeat(3, 0.45rem);
  gap: 2px;
}
.nuancier i {
  height: 0.45rem;
  border-radius: 2px;
}
.compte {
  min-width: 1.35rem;
  border-radius: 99px;
  padding: 0 0.4rem;
  background: var(--vert);
  color: #fff;
  font-size: 0.8rem;
  line-height: 1.35rem;
  text-align: center;
}
h2 {
  font-size: 0.875rem;
  font-weight: 700;
}
ul {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.15rem 0.25rem;
  margin: 0.25rem -0.5rem 0.7rem;
}
li button {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  width: 100%;
  min-height: 2.25rem;
  border: 1px solid transparent;
  border-radius: 10px;
  padding: 0 0.45rem;
  background: none;
  font-size: 0.875rem;
  line-height: 1.2;
  text-align: left;
}
li button:hover {
  background: var(--creux);
}
li button::before {
  content: '';
  flex: none;
  width: 0.85rem;
  height: 0.85rem;
  border-radius: 4px;
  background: var(--teinte);
}
.sols li button::before {
  width: 2rem;
  height: 1.15rem;
  border: 1px solid var(--bord);
  background-position: 3px 2px;
}
.filtre button[aria-pressed='false'] {
  color: var(--discret);
}
.filtre button[aria-pressed='false']::before {
  opacity: 0.35;
}
li button[aria-pressed='true'] {
  border-color: var(--vert);
  background: var(--creux);
  font-weight: 650;
}
.bilan {
  display: flex;
  justify-content: space-between;
  font-size: 0.875rem;
}
.bilan button {
  border: 0;
  padding: 0;
  background: none;
  color: var(--vert);
  font-weight: 650;
  text-decoration: underline;
}
@media (max-width: 800px) {
  .legende {
    inset: 4.35rem 0.5rem auto;
    flex-direction: column;
    align-items: flex-end;
    width: auto;
  }
  .carton {
    max-height: calc(100dvh - 8rem);
    overflow-y: auto;
  }
}
</style>
