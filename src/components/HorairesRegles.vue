<script setup lang="ts">
import { computed } from 'vue'
import { heure, jour, STATUTS } from '../affichage'
import { bornes, creneaux, saisons, type Saison } from '../horaires'
import { sourcesDe, statutA, type Instant, type Regle, type Source } from '../regles'
import FriseJour from './FriseJour.vue'
import LienSource from './LienSource.vue'

const props = defineProps<{ regles: Regle[]; sources: Source[]; instant: Instant }>()

/** Saisons dans l'ordre du calendrier, en commençant par celle du jour choisi. */
const liste = computed(() => {
  const l = saisons((t) => statutA(props.regles, t), bornes(props.regles)).map((s) => ({
    ...s,
    creneaux: creneaux(s.tranches),
    enCours: enCours(s),
  }))
  const i = l.findIndex((s) => s.enCours)
  return [...l.slice(i), ...l.slice(0, i)]
})
const conditions = computed(() => props.regles.filter((r) => r.condition))

function enCours({ du, au }: Saison) {
  const j = props.instant.jour
  return du <= au ? j >= du && j <= au : j >= du || j <= au
}

function phrase(plages: [string, string][]) {
  if (plages[0]![0] === '00:00' && plages[0]![1] === '24:00') return 'toute la journée'
  return plages.map(([de, a]) => `de ${heure(de)} à ${heure(a)}`).join(' et ')
}
</script>

<template>
  <ol>
    <li v-for="s in liste" :key="s.du" :class="{ active: s.enCours }">
      <h4>
        {{ s.annuelle ? 'Toute l’année' : `Du ${jour(s.du)} au ${jour(s.au)}` }}
      </h4>
      <FriseJour :tranches="s.tranches" :repere="s.enCours ? instant.heure : undefined" />
      <p v-for="c in s.creneaux" :key="c.resultat">
        <i :style="{ background: STATUTS[c.resultat].couleur }"></i>
        <strong>{{ STATUTS[c.resultat].libelle }}</strong> {{ phrase(c.plages) }}
      </p>
    </li>
  </ol>
  <p v-for="r in conditions" :key="r.condition" class="condition">
    {{ STATUTS[r.statut].libelle }} sous condition : {{ r.condition }}.
  </p>
  <LienSource v-for="s in sourcesDe(regles, sources)" :key="s.url" :source="s" />
</template>

<style scoped>
ol {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  list-style: none;
}
li {
  border: 1.5px solid var(--trait);
  border-radius: 14px;
  padding: 0.7rem 0.8rem;
}
li.active {
  border-color: var(--vert);
  background: var(--creux);
}
h4 {
  margin: 0 0 0.5rem;
  font-size: 0.95rem;
  font-weight: 700;
}
p {
  font-size: 0.9rem;
}
i {
  display: inline-block;
  width: 0.7rem;
  height: 0.7rem;
  margin-right: 0.35rem;
  border-radius: 4px;
}
.condition {
  margin-top: 0.4rem;
}
</style>
