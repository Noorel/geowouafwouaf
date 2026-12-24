<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { FeatureLike } from 'ol/Feature'
import Feature from 'ol/Feature'
import GeoJSON from 'ol/format/GeoJSON'
import { getCenter } from 'ol/extent'
import { fromLonLat } from 'ol/proj'
import { resumer, STATUTS, versHeure, versJour, versRang } from './affichage'
import CartePlages from './components/CartePlages.vue'
import ListePlages, { type Entree } from './components/ListePlages.vue'
import { DEPARTEMENTS } from './departements'
import { bilan, comparer, type Bilan, type Periode } from './ouverture'
import FichePlage from './components/FichePlage.vue'
import ReglageMoment from './components/ReglageMoment.vue'
import { filtreValide, passe, type Filtre } from './filtre'
import { memoire } from './memoire'
import { avecJour, maintenant, momentValide, pleinEte, type Moment } from './moment'
import { chercher, normaliser, plusProches } from './recherche'
import { decouper } from './portions'
import { carreau, SOLS, type Sol } from './sol'
import {
  endroits,
  reglesDePlage,
  statutA,
  statutCommun,
  statutPlage,
  type Referentiel,
  type Resultat,
  type Zone,
} from './regles'

/** Moment choisi à la main ; sans choix, la carte suit l'heure réelle. */
const choisi = memoire<Moment | null>('moment', null, momentValide)
const horloge = ref(maintenant())
const minuterie = setInterval(() => (horloge.value = maintenant()), 60_000)
onBeforeUnmount(() => clearInterval(minuterie))
const moment = computed(() => choisi.value ?? horloge.value)
const rang = computed({
  get: () => versRang(moment.value.date.slice(5)),
  set: (r) => (choisi.value = { ...moment.value, date: avecJour(moment.value.date, versJour(r)) }),
})
const minutes = computed({
  get: () => moment.value.minutes,
  set: (m) => (choisi.value = { ...moment.value, minutes: m }),
})
const instant = computed(() => ({
  jour: moment.value.date.slice(5),
  heure: versHeure(minutes.value),
}))

const fond = memoire<'plan' | 'photo'>('fond', 'plan', (v) => v === 'plan' || v === 'photo')
/** Centre et résolution de la carte. */
const vue = memoire<number[] | null>(
  'vue',
  null,
  (v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite) && v[2] > 0,
)
const derniere = memoire<string | null>('plage', null, (v) => typeof v === 'string')

const plages = shallowRef<Feature[]>([])
const communes = shallowRef<Feature[]>([])
const referentiel = shallowRef<Referentiel>({ communes: {}, departements: {} })
const selection = shallowRef<Feature | null>(null)
const cadrer = shallowRef<{ plages: Feature[]; entier?: boolean }>({ plages: [] })
const survol = shallowRef<Feature[]>([])
const visibles = shallowRef<Feature[] | null>(null)
const recherche = ref('')
const erreur = ref('')

async function charger(nom: string) {
  const r = await fetch(`${import.meta.env.BASE_URL}data/${nom}`)
  if (!r.ok) throw new Error(`${nom} : ${r.status}`)
  return r.json()
}

onMounted(async () => {
  try {
    const [geo, contours, regles] = await Promise.all(
      ['plages.json', 'communes.json', 'regles.json'].map(charger),
    )
    const format = new GeoJSON({ featureProjection: 'EPSG:3857' })
    referentiel.value = regles
    plages.value = format.readFeatures(geo)
    communes.value = format.readFeatures(contours)
    const trouver = (id: string | null) => plages.value.find((f) => f.get('id') === id)
    // Un lien reçu passe avant la dernière plage consultée.
    const recue = trouver(decodeURIComponent(location.hash.slice(1)))
    if (recue) aller([recue])
    else selection.value = trouver(derniere.value) ?? null
    watch(
      selection,
      (f) => {
        derniere.value = f?.get('id') ?? null
        history.replaceState(null, '', f ? `#${f.get('id')}` : location.pathname)
      },
      { immediate: true },
    )
  } catch (e) {
    erreur.value = `Les données n’ont pas pu être chargées (${e}). Rechargez la page.`
  }
})

// Recréée à chaque changement de date, d'heure ou de données : la carte se redessine.
const statut = computed(() => {
  const t = instant.value
  const { communes, departements } = referentiel.value
  return (f: FeatureLike) =>
    statutPlage(communes[f.get('insee')], f.get('id'), t, departements[f.get('dep')])
})

const parCommune = computed(() => Map.groupBy(plages.value, (f) => f.get('insee') as string))

const filtre = memoire<Filtre>('filtre', [], filtreValide)
const cocher = (k: Filtre[number]) =>
  (filtre.value = filtre.value.includes(k)
    ? filtre.value.filter((x) => x !== k)
    : [...filtre.value, k])
/** Plages qui passent le filtre au moment choisi. */
const retenues = computed(() =>
  filtre.value.length
    ? plages.value.filter((f) => passe(filtre.value, statut.value(f), f.get('sol')))
    : plages.value,
)
/** La plage ouverte reste sur la carte même si le filtre l'écarte. */
const tracees = computed(() => {
  const f = selection.value
  return !filtre.value.length || !f || retenues.value.includes(f)
    ? retenues.value
    : [...retenues.value, f]
})
const parCommuneRetenue = computed(() =>
  Map.groupBy(retenues.value, (f) => f.get('insee') as string),
)
const communesTracees = computed(() =>
  filtre.value.length
    ? communes.value.filter((c) => parCommuneRetenue.value.has(c.get('insee')))
    : communes.value,
)

/** La légende sert de filtre : clé, nom, puis couleur du statut ou motif du sol. */
const LEGENDE: Record<string, [Filtre[number], string, string][]> = {
  'Filtrer par règle': Object.entries(STATUTS).map(([k, s]) => [
    k as Resultat,
    s.libelle,
    s.couleur,
  ]),
  'Filtrer par sol': Object.entries(SOLS).map(([k, nom]) => [
    k as Sol,
    nom,
    `url(${carreau(k as Sol, '#e9e4d6').toDataURL()})`,
  ]),
}
/** Portions que leurs repères permettent de tracer. */
const portions = computed(() =>
  plages.value.flatMap((plage) =>
    (referentiel.value.communes[plage.get('insee')]?.zones ?? []).flatMap((zone) => {
      if (!zone.partielle || !zone.entre || !zone.plages.includes(plage.get('id'))) return []
      const geometry = decouper(plage.getGeometry()!, zone.entre)
      return geometry ? [new Feature({ geometry, plage, zone })] : []
    }),
  ),
)
const portionsTracees = computed(() => {
  if (!filtre.value.length) return portions.value
  const garde = new Set(tracees.value)
  return portions.value.filter((p) => garde.has(p.get('plage')))
})
const statutPortion = computed(() => {
  const t = instant.value
  return (f: FeatureLike) => statutA((f.get('zone') as Zone).regles, t)
})
/** Couleur du tracé : si toutes les portions sont dessinées, la plage garde celle du reste. */
const statutTrace = computed(() => {
  const t = instant.value
  const { communes, departements } = referentiel.value
  const tracees = Map.groupBy(portions.value, (p) => (p.get('plage') as Feature).get('id'))
  return (f: FeatureLike) => {
    const [id, c] = [f.get('id'), communes[f.get('insee')]]
    const n = c?.zones.filter((z) => z.partielle && z.plages.includes(id)).length
    return n && tracees.get(id)?.length === n
      ? statutA(reglesDePlage(c, id, departements[f.get('dep')]), t)
      : statut.value(f)
  }
})
const libelle = (f: Feature) => {
  const { communes, departements } = referentiel.value
  return resumer(endroits(communes[f.get('insee')], f.get('id'), instant.value, departements[f.get('dep')])) // prettier-ignore
}

const statutCommune = computed(() => {
  const parInsee = new Map(
    [...parCommuneRetenue.value].map(([insee, fs]) => [insee, statutCommun(fs.map(statut.value))]),
  )
  return (f: FeatureLike) => parInsee.get(f.get('insee')) ?? 'inconnu'
})

const index = computed(() => {
  return [
    ...[...parCommune.value.values()].map((fs) => ({
      cle: fs[0]!.get('insee') as string,
      titre: fs[0]!.get('commune') as string,
      detail: `${fs[0]!.get('dep')}, ${fs.length} plage${fs.length > 1 ? 's' : ''}`,
      texte: normaliser(fs[0]!.get('commune')),
      plages: fs,
    })),
    ...plages.value
      .filter((f) => f.get('nom'))
      .map((f) => ({
        cle: f.get('id') as string,
        titre: f.get('nom') as string,
        detail: `${f.get('commune')} (${f.get('dep')})`,
        texte: normaliser(`${f.get('nom')} ${f.get('commune')}`),
        plages: [f],
      })),
  ]
})

const resultats = computed(() => chercher(index.value, recherche.value))

function nomDe(f: Feature): string {
  const [nom, pres] = [f.get('nom'), f.get('pres')]
  return nom ?? (pres ? `Plage sans nom, près de « ${pres} »` : 'Plage sans nom')
}

function aller(fs: Feature[]) {
  cadrer.value = { plages: fs }
  survol.value = []
  onglet.value = 'ecran'
  selection.value = fs.length === 1 ? fs[0]! : null
  recherche.value = ''
}

const position = ref<'' | 'cherche' | 'refus'>('')
/** Cadre les plages de mer les plus proches. La position reste dans le navigateur. */
function autourDeMoi() {
  position.value = 'cherche'
  navigator.geolocation.getCurrentPosition(
    ({ coords }) => {
      position.value = ''
      const ici = fromLonLat([coords.longitude, coords.latitude]) as [number, number]
      const fs = plusProches(
        retenues.value.filter((f) => f.get('littoral')),
        ici,
        (f) => getCenter(f.getGeometry()!.getExtent()) as [number, number],
      )
      aller(fs)
      cadrer.value = { plages: fs, entier: true }
      selection.value = null
    },
    () => (position.value = 'refus'),
    { timeout: 10_000, maximumAge: 300_000 },
  )
}

const dep = memoire<string>('departement', '', (v) => typeof v === 'string' && v in DEPARTEMENTS)
const periode = ref<Periode>('annee')
const duDepartement = computed(() => plages.value.filter((f) => f.get('dep') === dep.value))
const aClasser = computed(() => retenues.value.filter((f) => f.get('dep') === dep.value))

/** Un petit littoral cadré en entier est déjà zoomé : c'est donc un choix, pas une déduction. */
const onglet = ref<'classement' | 'ecran'>('classement')
const classer = computed(() => !!dep.value && (onglet.value === 'classement' || !visibles.value))

function choisirDepartement() {
  onglet.value = 'classement'
  selection.value = null
  const cotieres = duDepartement.value.filter((f) => f.get('littoral'))
  cadrer.value = { plages: cotieres.length ? cotieres : duDepartement.value, entier: true }
}

const aConfirmer = (f: Feature) =>
  referentiel.value.communes[f.get('insee')]?.fiabilite === 'indicatif'

/** Plages du département regroupées par commune et par règles identiques, la plus ouverte d'abord. */
const classement = computed(() => {
  const { communes, departements } = referentiel.value
  const groupes = Map.groupBy(aClasser.value, (f) => {
    const zones = communes[f.get('insee')]?.zones ?? []
    return [f.get('insee'), ...zones.flatMap((z, i) => (z.plages.includes(f.get('id')) ? i : []))].join() // prettier-ignore
  })
  return [...groupes].map(([cle, fs]) => {
    const f = fs[0]!
    const commune = communes[f.get('insee')]
    const b = bilan(
      (t) => statutPlage(commune, f.get('id'), t, departements[f.get('dep')]),
      periode.value,
    )
    return { cle, plages: fs, bilan: b }
  })
})
const connu = (b: Bilan) => b.parts.some(([r]) => r !== 'inconnu')
const classees = computed<Entree[]>(() =>
  classement.value
    .filter((g) => connu(g.bilan))
    .sort(
      (a, b) =>
        comparer(a.bilan, b.bilan) ||
        // À ouverture égale : les règles vérifiées, puis les plages qui ont un nom.
        Number(aConfirmer(a.plages[0]!)) - Number(aConfirmer(b.plages[0]!)) ||
        Number(!a.plages[0]!.get('nom')) - Number(!b.plages[0]!.get('nom')),
    )
    .map((g) => {
      const f = g.plages[0]!
      const n = g.plages.length
      const noms = g.plages.flatMap((x) => x.get('nom') ?? [])
      return {
        ...g,
        nom: n === 1 ? nomDe(f) : `${f.get('commune')}, ${n} plages`,
        detail:
          n === 1 ? f.get('commune') : noms.slice(0, 3).join(', ') + (noms.length > 3 ? '…' : ''),
        statut: statut.value(f),
        libelle: libelle(f),
        aConfirmer: aConfirmer(f),
      }
    }),
)
const sansRegle = computed(() =>
  classement.value.reduce((n, g) => n + (connu(g.bilan) ? 0 : g.plages.length), 0),
)

const RANG = ['autorise', 'implicite', 'laisse', 'variable', 'interdit', 'inconnu']
/** Plages à l'écran, les plus ouvertes au moment choisi d'abord. */
const proches = computed<Entree[]>(() =>
  (visibles.value ?? [])
    .map((f) => ({
      cle: f.get('id'),
      nom: nomDe(f),
      detail: f.get('commune'),
      statut: statut.value(f),
      libelle: libelle(f),
      aConfirmer: aConfirmer(f),
      plages: [f],
    }))
    .sort(
      (a, b) => RANG.indexOf(a.statut) - RANG.indexOf(b.statut) || a.nom.localeCompare(b.nom, 'fr'),
    ),
)

const couverture = computed(() => {
  const total = new Set(plages.value.filter((f) => f.get('littoral')).map((f) => f.get('insee')))
  const faites = Object.values(referentiel.value.communes).filter((c) => c.fiabilite === 'verifie')
  return { total: total.size, faites: faites.length }
})
</script>

<template>
  <main>
    <CartePlages
      v-model:vue="vue"
      :plages="tracees"
      :communes="communesTracees"
      :portions="portionsTracees"
      :statut-portion
      :statut="statutTrace"
      :statut-commune
      :selection
      :cadrer
      :fond
      :survol
      @visibles="visibles = $event"
      @choisir="selection = $event"
      @commune="aller(parCommuneRetenue.get($event) ?? [])"
    />
    <fieldset class="fonds">
      <legend>Fond de carte</legend>
      <label><input v-model="fond" type="radio" value="plan" />Plan</label>
      <label><input v-model="fond" type="radio" value="photo" />Photo</label>
    </fieldset>
  </main>

  <div class="colonne">
    <header class="carton">
      <div class="marque">
        <img src="/logo.webp" alt="" width="51" height="64" />
        <div>
          <h1>Geo<span>Wouaf</span><span>Wouaf</span></h1>
          <p class="discret">Mon chien a-t-il droit à la plage ?</p>
        </div>
      </div>
      <form role="search" @submit.prevent="resultats[0] && aller(resultats[0].plages)">
        <input
          v-model="recherche"
          type="search"
          autocomplete="off"
          enterkeyhint="search"
          aria-label="Commune ou plage"
          placeholder="Commune ou plage"
        />
        <div v-if="recherche.trim().length > 1" class="resultats">
          <ul v-if="resultats.length">
            <li v-for="r in resultats" :key="r.cle">
              <button type="button" @click="aller(r.plages)">
                {{ r.titre }} <span class="discret">{{ r.detail }}</span>
              </button>
            </li>
          </ul>
          <p v-else class="discret">Aucune plage ni commune à ce nom.</p>
        </div>
      </form>
      <button
        type="button"
        class="autour"
        aria-label="Autour de moi"
        title="Autour de moi"
        :aria-busy="position === 'cherche'"
        :disabled="position === 'cherche' || !plages.length"
        @click="autourDeMoi"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="6" />
          <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
        </svg>
      </button>
      <ReglageMoment
        :moment
        :direct="!choisi"
        :ete="pleinEte(horloge.date)"
        @choisir="choisi = $event"
        @maintenant="choisi = null"
      />
      <p v-if="position === 'refus'" role="alert">
        Position indisponible. Autorisez la localisation ou cherchez une commune.
      </p>
      <p v-if="erreur" role="alert">{{ erreur }}</p>
    </header>

    <aside class="carton" aria-label="Plage choisie et légende">
      <div class="legende" :class="{ fiche: selection }">
        <ul
          v-for="(cles, titre) in LEGENDE"
          :key="titre"
          :aria-label="titre"
          :class="{
            filtre: cles.some(([k]) => filtre.includes(k)),
            sols: titre === 'Filtrer par sol',
          }"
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
        <p v-if="filtre.length" class="bilan">
          {{ retenues.length.toLocaleString('fr-FR') }} plages sur
          {{ plages.length.toLocaleString('fr-FR') }}
          <button type="button" @click="filtre = []">Tout afficher</button>
        </p>
        <p v-else-if="!dep && !visibles" class="bilan discret">
          Touchez une règle ou un sol pour filtrer la carte.
        </p>
      </div>
      <FichePlage
        v-if="selection"
        :id="selection.get('id')"
        :key="selection.get('id')"
        v-model:rang="rang"
        v-model:minutes="minutes"
        :nom="nomDe(selection)"
        :nom-commune="`${selection.get('commune')} (${selection.get('dep')})`"
        :commune="referentiel.communes[selection.get('insee')]"
        :departement="referentiel.departements[selection.get('dep')]"
        :approchee="selection.get('approchee') || selection.getGeometry()?.getType() === 'Point'"
        :sol="selection.get('sol')"
        :sol-de="selection.get('solDe')"
        :instant
        @fermer="selection = null"
      />
      <template v-else>
        <select v-model="dep" aria-label="Département" @change="choisirDepartement">
          <option value="">Choisir un département</option>
          <option v-for="(nom, code) in DEPARTEMENTS" :key="code" :value="code">
            {{ nom }} ({{ code }})
          </option>
        </select>
        <div v-if="dep && visibles" class="onglets pastilles" role="group" aria-label="Liste">
          <button type="button" :aria-pressed="classer" @click="choisirDepartement">
            Classement : {{ DEPARTEMENTS[dep] }}
          </button>
          <button type="button" :aria-pressed="!classer" @click="onglet = 'ecran'">
            À l’écran
          </button>
        </div>
        <section v-if="visibles && !classer">
          <h2>Plages à l’écran</h2>
          <p v-if="!proches.length" class="discret">
            {{
              filtre.length
                ? 'Aucune plage ici ne passe le filtre.'
                : 'Aucune plage ici. Déplacez la carte.'
            }}
          </p>
          <ListePlages :entrees="proches" @choisir="aller" @survoler="survol = $event" />
        </section>
        <section v-else-if="dep">
          <h2>Les plus ouvertes aux chiens</h2>
          <div class="periode pastilles" role="group" aria-label="Période du classement">
            <button type="button" :aria-pressed="periode === 'annee'" @click="periode = 'annee'">
              Toute l’année
            </button>
            <button type="button" :aria-pressed="periode === 'ete'" @click="periode = 'ete'">
              Du 15 juin au 15 sept.
            </button>
          </div>
          <p class="discret">
            Part du temps où les chiens sont admis, en laisse ou non, entre 8 h et 20 h.
            <template v-if="sansRegle">
              Non classées, faute de règle trouvée : {{ sansRegle }} plages.
            </template>
          </p>
          <p v-if="filtre.length && !classees.length">
            Aucune plage classée du département ne passe le filtre au moment choisi.
          </p>
          <ListePlages
            :key="dep + periode"
            :entrees="classees"
            @choisir="aller"
            @survoler="survol = $event"
          />
        </section>
      </template>
      <footer>
        <p v-if="!selection && !visibles && !dep" class="aide">
          Touchez une commune, puis une plage, pour voir ses horaires et ses sources.
        </p>
        <p class="discret">
          {{ couverture.faites }} communes littorales sur {{ couverture.total }} vérifiées sur
          source officielle. L’arrêté affiché sur place fait foi.
          <a href="/data/regles.csv" download="geowouafwouaf-regles.csv">
            Toutes les règles et leurs sources (tableur)</a
          >
        </p>
      </footer>
    </aside>
  </div>
</template>

<style scoped>
main {
  position: fixed;
  inset: 0;
}
.colonne {
  position: fixed;
  inset: 1rem auto 1rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  width: 24rem;
  pointer-events: none;
}
.carton {
  border-radius: 18px;
  background: var(--fond);
  box-shadow: var(--ombre);
  pointer-events: auto;
}
header {
  position: relative;
  z-index: 1;
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 0.75rem 0.5rem;
  padding: 1rem;
}
header > :not(form, .autour) {
  grid-column: 1 / -1;
}
aside {
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 1rem;
  scrollbar-width: thin;
}
.marque {
  display: flex;
  align-items: center;
  gap: 0.75rem;
}
h1 {
  color: var(--vert);
  font-size: 1.6rem;
  font-weight: 800;
  line-height: 1.1;
}
h1 span {
  color: var(--pomme);
}
h1 span + span {
  color: var(--marine);
}
form {
  position: relative;
}
form input {
  width: 100%;
  height: 2.75rem;
  border: 1.5px solid var(--bord);
  border-radius: 12px;
  padding: 0 0.9rem;
  background: var(--fond);
}
form input::placeholder {
  color: var(--discret);
}
/* Posés par-dessus le reste : la page ne saute pas pendant la frappe. */
.resultats {
  position: absolute;
  z-index: 2;
  inset: calc(100% + 0.35rem) 0 auto;
  max-height: min(24rem, 55dvh);
  overflow-y: auto;
  border-radius: 12px;
  padding: 0.35rem;
  background: var(--fond);
  box-shadow: var(--ombre);
}
.resultats p {
  padding: 0.6rem;
}
.resultats button {
  display: flex;
  justify-content: space-between;
  align-items: baseline;
  gap: 1rem;
  width: 100%;
  border: 0;
  border-radius: 8px;
  padding: 0.6rem;
  background: none;
  text-align: left;
}
.autour {
  width: 2.75rem;
  height: 2.75rem;
  border: 0;
  border-radius: 12px;
  background: var(--sable);
}
.autour:hover {
  filter: brightness(0.96);
}
.autour:disabled {
  opacity: 0.6;
  cursor: default;
}
.autour svg {
  display: block;
  width: 1.35rem;
  margin: auto;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.25;
  stroke-linecap: round;
}
.resultats button:hover,
.resultats button:focus-visible {
  background: var(--creux);
}
.resultats button:focus-visible {
  outline-offset: -3px;
}
.resultats .discret {
  text-align: right;
}
footer {
  display: grid;
  gap: 0.6rem;
}
article + footer {
  margin-top: 1.25rem;
  border-top: 1px solid var(--trait);
  padding-top: 1rem;
}
aside > select {
  width: 100%;
}
aside > select + footer {
  margin-top: 1rem;
}
aside section {
  margin: 1rem 0;
}
aside section h2 {
  margin-bottom: 0.4rem;
  font-size: 1.15rem;
  font-weight: 750;
}
.onglets {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.75rem;
}
.periode {
  display: flex;
  gap: 0.4rem;
  margin-bottom: 0.5rem;
}
.legende {
  margin-bottom: 0.75rem;
  font-size: 0.9rem;
}
.legende ul {
  display: flex;
  flex-wrap: wrap;
  gap: 0.15rem;
}
.legende button {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  min-height: 2rem;
  border: 1px solid transparent;
  border-radius: 99px;
  padding: 0 0.5rem;
  background: none;
  white-space: nowrap;
}
.legende button:hover {
  background: var(--creux);
}
.filtre button[aria-pressed='false'] {
  color: var(--discret);
}
.filtre button[aria-pressed='false']::before {
  opacity: 0.35;
}
.legende button[aria-pressed='true'] {
  border-color: var(--vert);
  background: var(--creux);
  font-weight: 650;
}
.legende li button::before {
  content: '';
  flex: none;
  width: 0.85rem;
  height: 0.85rem;
  border-radius: 4px;
  background: var(--teinte);
}
.bilan {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0 0.6rem;
}
.bilan button {
  color: var(--vert);
  font-weight: 650;
  text-decoration: underline;
}
.sols li button::before {
  width: 2.25rem;
  height: 1.25rem;
  border: 1px solid var(--bord);
  background-position: 3px 2px;
}
.fonds {
  position: absolute;
  top: 1rem;
  right: 4.5rem;
  display: flex;
  margin: 0;
  border: 0;
  border-radius: 12px;
  padding: 0.25rem;
  background: var(--fond);
  box-shadow: var(--ombre);
}
.fonds legend,
.fonds input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}
.fonds label {
  border-radius: 9px;
  padding: 0.25rem 0.8rem;
  line-height: 1.5rem;
  cursor: pointer;
}
.fonds label:has(:checked) {
  background: var(--vert);
  color: #fff;
}
.fonds label:has(:focus-visible) {
  outline: 3px solid #2f7fc0;
}
/* Sur grand écran, la légende reste sur la carte même quand une fiche est ouverte. */
@media (min-width: 1200px) {
  .legende {
    position: fixed;
    z-index: 1;
    bottom: 2.25rem;
    left: 26rem;
    margin: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    max-width: calc(100vw - 27rem);
    border-radius: 12px;
    padding: 0.4rem 0.6rem;
    background: var(--fond);
    box-shadow: var(--ombre);
  }
  .legende ul {
    display: contents;
  }
}
@media (max-width: 800px) {
  /* Une ligne par groupe, à faire glisser ; la fiche ouverte dit déjà sa règle et son sol. */
  .legende.fiche {
    display: none;
  }
  .legende ul {
    flex-wrap: nowrap;
    overflow-x: auto;
    padding-right: 2.5rem;
    scrollbar-width: none;
    /* Le fondu montre que la ligne continue. */
    mask-image: linear-gradient(to right, #000 calc(100% - 3rem), transparent);
  }
  main {
    position: relative;
    inset: auto;
  }
  .colonne {
    display: contents;
  }
  header {
    position: fixed;
    inset: 0.5rem 0.5rem auto;
    grid-template-columns: auto 1fr auto;
    gap: 0.5rem;
    padding: 0.5rem;
  }
  header > .marque {
    grid-column: auto;
  }
  .marque > div {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
  .marque img {
    width: 35px;
    height: 44px;
  }
  aside {
    max-height: 50dvh;
    border-radius: 18px 18px 0 0;
  }
  .aide {
    display: none;
  }
  .fonds {
    top: auto;
    bottom: 1.75rem;
    right: 0.5rem;
  }
}
</style>
