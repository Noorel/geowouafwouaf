<script setup lang="ts">
import { computed } from 'vue'
import { FIABILITE, heure, jour, resumer, STATUTS } from '../affichage'
import { direPartie, type Classee, type Partie } from '../ete'
import { bornes, tranches } from '../horaires'
import {
  endroits,
  nomAcces,
  statutPlage,
  type Commune,
  type Departement,
  type Instant,
} from '../regles'
import { SOLS, sourceSol, type Sol } from '../sol'
import CalendrierRegles from './CalendrierRegles.vue'
import FriseJour from './FriseJour.vue'
import HorairesRegles from './HorairesRegles.vue'

const props = defineProps<{
  id: string
  nom: string
  nomCommune: string
  commune?: Commune
  departement?: Departement
  approchee: boolean
  nomDe?: string
  sansChemin?: boolean
  sol?: Sol
  solDe?: string
  instant: Instant
  /** Commerces proches, si la plage est au classement de l'été. */
  classee?: Classee
  /** Partie classée, pour dire ses heures d'été. */
  enEte?: Partie
}>()
const rang = defineModel<number>('rang', { required: true })
const minutes = defineModel<number>('minutes', { required: true })
defineEmits<{ fermer: [] }>()

const statutA = computed(() => {
  const { commune, id, departement } = props
  return (t: Instant) => statutPlage(commune, id, t, departement)
})
const resultat = computed(() => statutA.value(props.instant))
const statut = computed(() => STATUTS[resultat.value])
const lieux = computed(() => endroits(props.commune, props.id, props.instant, props.departement))
const documentee = computed(
  () =>
    !!(props.commune && props.commune.fiabilite !== 'introuvable') ||
    !!props.departement?.regles.length,
)
/** Journée choisie, toutes règles confondues, et moment du prochain changement. */
const journee = computed(() => {
  const regles = [
    ...(props.commune?.regles ?? []),
    ...zones.value.flatMap((z) => z.regles),
    ...(props.departement?.regles ?? []),
  ]
  return tranches(statutA.value, bornes(regles), props.instant.jour)
})
const suite = computed(() => {
  const i = journee.value.findIndex((t) => props.instant.heure < t.a)
  const t = journee.value[i]
  if (!t || journee.value.length === 1)
    return resultat.value === 'variable' ? '' : 'toute la journée'
  if (t.a === '24:00') return 'jusqu’à minuit'
  const apres = STATUTS[journee.value[i + 1]!.resultat].libelle.toLowerCase()
  return `jusqu’à ${heure(t.a)}, puis ${apres}`
})
const zones = computed(() => props.commune?.zones.filter((z) => z.plages.includes(props.id)) ?? [])
const autres = computed(
  () => props.commune?.zones.filter((z) => !z.plages.includes(props.id)) ?? [],
)
const commerces = computed(() =>
  (['boulangerie', 'glacier'] as const).flatMap((genre) => {
    const c = props.classee?.[genre]
    return c ? [{ genre, ...c }] : []
  }),
)
const siteDuNom = computed(() => props.nomDe && new URL(props.nomDe).hostname.replace(/^www\./, ''))
const couverte = computed(() => zones.value.some((z) => !z.partielle))
</script>

<template>
  <article>
    <div class="tete">
      <div>
        <h2>{{ nom }}</h2>
        <p class="discret">{{ nomCommune }}</p>
      </div>
      <button class="rond" type="button" aria-label="Fermer la fiche" @click="$emit('fermer')">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
    </div>
    <p class="statut" role="status" :class="resultat" :style="{ background: statut.couleur }">
      {{ resumer(lieux) }}
      <span v-if="documentee && suite">{{ suite }}</span>
    </p>
    <ul v-if="resultat === 'variable'" class="lieux" aria-label="Selon l’endroit">
      <li
        v-for="l in lieux"
        :key="l.zone?.nom ?? ''"
        :style="{ '--teinte': STATUTS[l.resultat].couleur }"
      >
        <strong>{{ STATUTS[l.resultat].libelle }}</strong>
        <span>{{
          l.zone?.nom ?? (lieux.length > 1 ? 'Reste de la plage' : 'Toute la plage')
        }}</span>
        <span v-if="l.condition" class="discret">Condition : {{ l.condition }}</span>
        <details v-if="l.zone?.entre" class="discret">
          <summary>Comment cette zone est tracée</summary>
          Tracé sur la carte d’après : {{ l.zone.repere }}
        </details>
        <span v-else-if="l.zone" class="discret">
          Limites non situées sur la carte, suivre les panneaux
        </span>
      </li>
    </ul>
    <template v-if="documentee">
      <h3>Le {{ jour(instant.jour) }}</h3>
      <FriseJour :tranches="journee" :repere="instant.heure" />
    </template>
    <p v-if="enEte"><strong>En juillet et août :</strong> {{ direPartie(enEte) }}</p>
    <p v-if="classee?.doute">{{ classee.doute }}</p>
    <p v-if="classee" class="discret">
      À pied :
      <template v-for="(c, i) in commerces" :key="c.genre"
        >{{ i ? ', ' : '' }}{{ c.genre }}
        <a
          :href="`https://www.openstreetmap.org/${c.osm}`"
          target="_blank"
          rel="noopener noreferrer"
          >{{ c.nom ?? 'sans nom' }}</a
        >
        à {{ c.m }} m</template
      >. Commerces d’après OpenStreetMap, trajets IGN.
    </p>
    <p v-if="sol && solDe" class="discret">
      {{ SOLS[sol] }}, d’après
      <a :href="sourceSol(solDe).url" target="_blank" rel="noopener noreferrer">{{
        sourceSol(solDe).nom
      }}</a>
    </p>
    <p v-if="nomDe" class="discret">
      Nom lu sur
      <a :href="nomDe" target="_blank" rel="noopener noreferrer">{{ siteDuNom }}</a>
    </p>
    <p v-if="sansChemin" class="discret">
      Aucun chemin à moins de 120 m sur les cartes d’OpenStreetMap et de l’IGN : accès peut-être
      difficile, ou par la mer.
    </p>
    <p v-if="approchee" class="discret">Emprise approximative sur la carte.</p>

    <p v-if="!commune" class="discret">
      Cette commune n’a pas encore été vérifiée. Consultez la mairie ou le panneau à l’entrée.
    </p>
    <template v-else>
      <p class="fiabilite" :class="commune.fiabilite">
        <strong>{{ FIABILITE[commune.fiabilite] }}</strong>, vérifié le
        {{ new Date(commune.verifieLe).toLocaleDateString('fr-FR')
        }}{{ commune.reluLe ? ', confirmé par une seconde lecture' : '' }}
      </p>
      <p v-for="p in commune.plans" :key="p.url" class="plan">
        <a :href="p.url" target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 4 3 6.5v13L9 17l6 3 6-2.5v-13L15 7 9 4Zm0 0v13m6-10v13" />
          </svg>
          {{ p.titre }}
        </a>
      </p>
      <section v-for="z in zones" :key="z.nom">
        <h3>{{ z.nom }}<template v-if="z.partielle"> (portion)</template></h3>
        <HorairesRegles :instant :regles="z.regles" :sources="commune.sources" />
        <p v-if="z.acces?.length" class="discret">
          {{ z.acces.map(nomAcces).join(', ') }} : à repérer sur la carte. Positions :
          <template v-for="(s, i) in commune.accesDe" :key="s.url"
            >{{ i ? ', ' : ''
            }}<a :href="s.url" target="_blank" rel="noopener noreferrer">{{ s.titre }}</a></template
          >.
        </p>
        <p v-if="z.note" class="discret">{{ z.note }}</p>
      </section>
      <section v-if="!couverte && commune.regles.length">
        <h3>Règle générale de la commune</h3>
        <HorairesRegles :instant :regles="commune.regles" :sources="commune.sources" />
      </section>
      <section v-if="commune.note">
        <h3>Remarques</h3>
        <p class="discret">{{ commune.note }}</p>
      </section>
      <details v-if="autres.length">
        <summary>Autres secteurs de la commune ({{ autres.length }})</summary>
        <section v-for="z in autres" :key="z.nom">
          <h3>{{ z.nom }}</h3>
          <HorairesRegles :instant :regles="z.regles" :sources="commune.sources" />
          <p v-if="z.note" class="discret">{{ z.note }}</p>
        </section>
      </details>
    </template>

    <section v-if="departement?.regles.length">
      <h3>Règle du département</h3>
      <HorairesRegles :instant :regles="departement.regles" :sources="departement.sources" />
      <p v-if="departement.note" class="discret">{{ departement.note }}</p>
    </section>

    <section v-if="documentee">
      <h3>L’année d’un coup d’œil</h3>
      <p class="discret">Touchez le calendrier pour choisir un jour et une heure.</p>
      <CalendrierRegles v-model:rang="rang" v-model:minutes="minutes" :statut="statutA" />
    </section>
  </article>
</template>

<style scoped>
.tete {
  display: flex;
  justify-content: space-between;
  gap: 0.75rem;
}
h2 {
  font-size: 1.35rem;
  font-weight: 750;
  line-height: 1.15;
}
h3 {
  margin: 1.1rem 0 0.2rem;
  font-size: 1rem;
}
p + p {
  margin-top: 0.4rem;
}
summary {
  cursor: pointer;
}
.rond svg {
  width: 1.1rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.5;
  stroke-linecap: round;
}
.plan a {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  margin-top: 0.7rem;
  font-weight: 600;
}
.plan svg {
  flex: none;
  width: 1.2rem;
  fill: none;
  stroke: currentColor;
  stroke-width: 2;
  stroke-linejoin: round;
}
.statut {
  margin: 0.2rem 0 0.9rem;
  border-radius: 12px;
  padding: 0.7rem 1rem;
  color: #fff;
  font-size: 1.25rem;
  font-weight: 700;
}
.statut span {
  display: block;
  font-size: 1rem;
  font-weight: 500;
}
.statut.variable,
.statut.implicite {
  color: var(--encre);
}
.statut.inconnu {
  color: #fff;
  background: #566b75 !important;
}
.lieux {
  display: grid;
  gap: 0.6rem;
}
.lieux li {
  border-left: 5px solid var(--teinte);
  padding-left: 0.7rem;
}
.lieux span {
  display: block;
}
.fiabilite {
  margin-top: 0.8rem;
  border-left: 4px solid var(--bord);
  padding-left: 0.7rem;
  font-size: 0.875rem;
}
.fiabilite.verifie {
  border-color: #0b9e78;
}
.fiabilite.indicatif {
  border-color: #f0a202;
}
article > details > summary {
  margin-top: 1.1rem;
  font-weight: 600;
}
</style>
