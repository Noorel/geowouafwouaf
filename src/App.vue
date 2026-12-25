<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue'
import type { FeatureLike } from 'ol/Feature'
import Feature from 'ol/Feature'
import GeoJSON from 'ol/format/GeoJSON'
import { getCenter } from 'ol/extent'
import Point from 'ol/geom/Point'
import { fromLonLat } from 'ol/proj'
import { resumer, versHeure, versJour, versRang } from './affichage'
import CartePlages from './components/CartePlages.vue'
import IconeChevron from './components/IconeChevron.vue'
import LegendeFiltre from './components/LegendeFiltre.vue'
import ListePlages, { type Entree } from './components/ListePlages.vue'
import TopVilles, { type Ville } from './components/TopVilles.vue'
import { DEPARTEMENTS } from './departements'
import { direPartie, partieClassee, type Classee } from './ete'
import { bilan, comparer, type Bilan, type Periode } from './ouverture'
import FichePlage from './components/FichePlage.vue'
import PanneauPlages from './components/PanneauPlages.vue'
import ReglageMoment from './components/ReglageMoment.vue'
import { etroit, hauteur } from './ecran'
import { filtreValide, passe, type Filtre } from './filtre'
import { memoire } from './memoire'
import { avecJour, maintenant, momentValide, pleinEte, type Moment } from './moment'
import { chercher, normaliser, plusProches } from './recherche'
import { sansDoublons } from './doublons'
import { decouper } from './portions'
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
import type { Cran, Hauteurs } from './tiroir'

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
/** La vignette montre le fond qu'un appui affichera. */
const autreFond = computed(() => (fond.value === 'plan' ? 'photo' : 'plan'))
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
const classeesTop = shallowRef<Classee[]>([])
const selection = shallowRef<Feature | null>(null)
const cadrer = shallowRef<{ plages: Feature[]; entier?: boolean }>({ plages: [] })
const survol = shallowRef<Feature[]>([])
const visibles = shallowRef<Feature[] | null>(null)
const recherche = ref('')
const erreur = ref('')

/** Rangs des zones de la commune qui citent la plage : même liste, mêmes règles. */
const zonesDe = (f: Feature) =>
  (referentiel.value.communes[f.get('insee')]?.zones ?? []).flatMap((z, i) =>
    z.plages.includes(f.get('id')) ? i : [],
  )

async function charger(nom: string) {
  // Revérifié à chaque visite : une page neuve ne doit pas lire des données d'avant sa mise en ligne.
  const r = await fetch(`${import.meta.env.BASE_URL}data/${nom}`, { cache: 'no-cache' })
  if (!r.ok) throw new Error(`${nom} : ${r.status}`)
  return r.json()
}

onMounted(async () => {
  try {
    const [geo, contours, regles, top] = await Promise.all(
      ['plages.json', 'communes.json', 'regles.json', 'top.json'].map(charger),
    )
    const format = new GeoJSON({ featureProjection: 'EPSG:3857' })
    referentiel.value = regles
    const { plages: gardees, remplacants } = sansDoublons(format.readFeatures(geo), (f) =>
      zonesDe(f).join(),
    )
    plages.value = gardees
    communes.value = format.readFeatures(contours)
    classeesTop.value = top.plages
    const trouver = (id: string | null) =>
      plages.value.find((f) => f.get('id') === id) ?? remplacants.get(id ?? '')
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
/** Couleurs que prend une plage sur la carte : la sienne, celle du reste, celles de ses portions. */
const couleurs = (f: Feature) => [
  statut.value(f),
  statutTrace.value(f),
  ...(portionsDe.value.get(f) ?? []).map(statutPortion.value),
]
const passeAvec = (f: Feature, r: Resultat) => passe(filtre.value, r, f.get('sol'))
/** Plages qui passent le filtre au moment choisi, en entier ou par une portion. */
const retenues = computed(() =>
  filtre.value.length
    ? plages.value.filter((f) => couleurs(f).some((r) => passeAvec(f, r)))
    : plages.value,
)
/** Un morceau se dessine si sa couleur passe, ou si la plage passe en entier ou est ouverte. */
const montre = computed(
  () => (f: Feature, r: Resultat) =>
    !filtre.value.length ||
    f === selection.value ||
    passeAvec(f, statut.value(f)) ||
    passeAvec(f, r),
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
/** Accès numérotés ; ceux que cite une règle portent sa zone. Toucher un accès ouvre sa plage. */
const acces = computed(() =>
  Object.values(referentiel.value.communes).flatMap((c) =>
    (c.acces ?? []).flatMap(({ nom, point }) => {
      const zone = c.zones.find((z) => z.acces?.includes(nom))
      const ici = fromLonLat(point)
      const ecart = (f: Feature) => {
        const [x, y] = f.getGeometry()!.getClosestPoint(ici) as [number, number]
        return Math.hypot(x - ici[0]!, y - ici[1]!)
      }
      const plage = (parCommune.value.get(c.insee) ?? [])
        .filter((f) => !zone?.plages.length || zone.plages.includes(f.get('id')))
        .map((f) => ({ f, m: ecart(f) }))
        .sort((a, b) => a.m - b.m)[0]?.f
      return plage ? [new Feature({ geometry: new Point(ici), nom, zone, plage })] : []
    }),
  ),
)
const accesTraces = computed(() => {
  if (!filtre.value.length) return acces.value
  const garde = new Set(tracees.value)
  return acces.value.filter((a) => {
    const plage = a.get('plage') as Feature
    const r = a.get('zone') ? statutPortion.value(a) : statutTrace.value(plage)
    return garde.has(plage) && montre.value(plage, r)
  })
})
const portionsTracees = computed(() => {
  if (!filtre.value.length) return portions.value
  const garde = new Set(tracees.value)
  return portions.value.filter((p) => {
    const plage = p.get('plage') as Feature
    // Sous une portion écartée, le reste de la plage ne doit pas se voir : la carte la laisse en blanc.
    const visibles = [statutPortion.value(p), statutTrace.value(plage)]
    return garde.has(plage) && visibles.some((r) => montre.value(plage, r))
  })
})
const statutPortion = computed(() => {
  const t = instant.value
  return (f: FeatureLike) => statutA((f.get('zone') as Zone).regles, t)
})
const portionsDe = computed(() => Map.groupBy(portions.value, (p) => p.get('plage') as Feature))
/** Couleur du tracé : si toutes les portions sont dessinées, la plage garde celle du reste. */
const statutTrace = computed(() => {
  const t = instant.value
  const { communes, departements } = referentiel.value
  const tracees = portionsDe.value
  return (f: FeatureLike) => {
    const [id, c] = [f.get('id'), communes[f.get('insee')]]
    const n = c?.zones.filter((z) => z.partielle && z.plages.includes(id)).length
    return n && tracees.get(f as Feature)?.length === n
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
    [...parCommuneRetenue.value].map(([insee, fs]) => [
      insee,
      statutCommun(
        filtre.value.length
          ? fs.flatMap((f) => couleurs(f).filter((r) => passeAvec(f, r)))
          : fs.map(statut.value),
      ),
    ]),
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

function aller(fs: Feature[], depuisTop = false) {
  top.value = depuisTop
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
  top.value = false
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
    return [f.get('insee'), ...zonesDe(f)].join()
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

/** Classement national : ouvert les soirs d'été, près d'une boulangerie et d'un glacier. */
const top = ref(false)
const parId = computed(() => new Map(plages.value.map((f) => [f.get('id') as string, f])))
const meilleures = computed(() => {
  const { communes, departements } = referentiel.value
  return classeesTop.value.flatMap((classee) => {
    const plage = parId.value.get(classee.id)
    // Une règle changée depuis le classement retire la plage.
    const partie = plage && partieClassee(classee, communes[plage.get('insee')], departements[plage.get('dep')]) // prettier-ignore
    return plage && partie ? [{ classee, plage, partie }] : []
  })
})
/** Ces plages par ville ; le fichier les donne déjà de la mieux placée à la moins bien placée. */
const villes = computed<Ville[]>(() =>
  [...Map.groupBy(meilleures.value, (x) => x.plage.get('insee') as string)].map(([insee, xs]) => ({
    insee,
    nom: `${xs[0]!.plage.get('commune')} (${xs[0]!.plage.get('dep')})`,
    plages: xs.map(({ classee, plage, partie }) => ({
      plage,
      nom: nomDe(plage),
      ete: direPartie(partie),
      classee,
    })),
  })),
)
const villeOuverte = ref('')
const classeeDe = (f: Feature) => meilleures.value.find((x) => x.plage === f)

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

/** Panneau ouvert sur la carte : sur téléphone, un seul à la fois. */
const panneau = ref<'' | 'moment' | 'legende'>('')
const basculer = (p: 'moment' | 'legende', ouvert: boolean) => (panneau.value = ouvert ? p : '')
const cran = ref<Cran>('mi')
// Une plage choisie doit se voir, même si la liste était repliée.
watch(selection, (f) => {
  if (!f) return
  if (cran.value === 'bas') cran.value = 'mi'
  if (etroit.value) panneau.value = ''
})
const ouvert = computed(() => Math.round(hauteur.value * 0.46))
const hauteurs = computed<Hauteurs>(() => ({
  bas: 84,
  // Vue de loin, sans rien à lister, le panneau laisse la place à la carte.
  mi: selection.value || visibles.value || dep.value || top.value ? ouvert.value : 244,
  haut: hauteur.value - 116,
}))
/** Hauteur de carte couverte par le panneau ; plein écran, on garde le cadrage à mi-hauteur. */
const couvert = computed(() =>
  etroit.value ? hauteurs.value[cran.value === 'bas' ? 'bas' : 'mi'] : 0,
)

const carte = useTemplateRef('carte')
/** Retour au point de départ : la France entière, sans plage ni département choisis. */
async function accueil() {
  selection.value = null
  top.value = false
  dep.value = ''
  await nextTick() // le panneau change de hauteur, donc le cadrage aussi
  carte.value?.franceEntiere(400)
}

const titre = computed(() => {
  if (top.value) return `Top ${villes.value.length} des villes`
  if (visibles.value && !classer.value) return 'Plages à l’écran'
  return dep.value ? 'Les plus ouvertes aux chiens' : 'Où allez-vous ?'
})

const couverture = computed(() => {
  const total = new Set(plages.value.filter((f) => f.get('littoral')).map((f) => f.get('insee')))
  const faites = Object.values(referentiel.value.communes).filter((c) => c.fiabilite === 'verifie')
  return { total: total.size, faites: faites.length }
})
</script>

<template>
  <main :style="{ '--bas': `${couvert}px` }">
    <CartePlages
      ref="carte"
      v-model:vue="vue"
      :plages="tracees"
      :communes="communesTracees"
      :portions="portionsTracees"
      :acces="accesTraces"
      :statut-portion
      :statut="statutTrace"
      :montre="montre"
      :statut-commune
      :selection
      :cadrer
      :fond
      :survol
      :bas="couvert"
      :bas-ouvert="etroit ? ouvert : 0"
      @visibles="visibles = $event"
      @choisir="selection = $event"
      @commune="aller(parCommuneRetenue.get($event) ?? [])"
      @pointerdown="etroit && (panneau = '')"
    />
    <button
      type="button"
      class="accueil"
      aria-label="Voir toute la France"
      title="Voir toute la France"
      @click="accueil"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11l8-7 8 7M6 9.5V20h12V9.5" /></svg>
    </button>
    <button
      type="button"
      class="fond"
      :class="autreFond"
      :aria-label="autreFond === 'photo' ? 'Afficher la photo aérienne' : 'Afficher le plan'"
      :title="autreFond === 'photo' ? 'Photo aérienne' : 'Plan'"
      @click="fond = autreFond"
    >
      <span>{{ autreFond === 'photo' ? 'Photo' : 'Plan' }}</span>
    </button>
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
          @focus="etroit && (panneau = '')"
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
        :ouvert="panneau === 'moment'"
        :moment
        :direct="!choisi"
        :ete="pleinEte(horloge.date)"
        @update:ouvert="basculer('moment', $event)"
        @choisir="choisi = $event"
        @maintenant="choisi = null"
      />
      <p v-if="position === 'refus'" role="alert">
        Position indisponible. Autorisez la localisation ou cherchez une commune.
      </p>
      <p v-if="erreur" role="alert">{{ erreur }}</p>
    </header>

    <PanneauPlages v-model:cran="cran" :hauteurs>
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
        :nom-de="selection.get('nomDe')"
        :sans-chemin="selection.get('sansChemin')"
        :sol="selection.get('sol')"
        :sol-de="selection.get('solDe')"
        :instant
        :classee="classeeDe(selection)?.classee"
        :en-ete="classeeDe(selection)?.partie"
        @fermer="selection = null"
      />
      <template v-else>
        <div class="tete">
          <h2>{{ titre }}</h2>
          <span v-if="!top && visibles && !classer && proches.length" class="discret">
            {{ proches.length }}
          </span>
          <span v-else-if="!top && classer && cran === 'bas'" class="discret">
            {{ DEPARTEMENTS[dep] }}
          </span>
          <button
            type="button"
            class="rond"
            :aria-label="cran === 'bas' ? 'Déplier la liste' : 'Replier la liste'"
            :aria-expanded="cran !== 'bas'"
            aria-controls="liste"
            @click="cran = cran === 'bas' ? 'mi' : 'bas'"
          >
            <IconeChevron :haut="etroit === (cran === 'bas')" />
          </button>
        </div>
        <div v-if="top" v-show="cran !== 'bas'" id="liste">
          <div class="pastilles">
            <button type="button" @click="top = false">Retour aux plages</button>
          </div>
          <p class="discret">
            Villes où un texte officiel admet le chien sur une plage chaque soir de juillet et août,
            au plus tard à partir de 20 h. D’abord celles qui ont une boulangerie et un glacier à
            moins d’un kilomètre à pied, puis celles qui n’ont que l’un des deux. Horaires des
            commerces non vérifiés. Commerces ©
            <a
              href="https://www.openstreetmap.org/copyright"
              target="_blank"
              rel="noopener noreferrer"
              >OpenStreetMap</a
            >, trajets IGN.
          </p>
          <TopVilles
            v-model:ouverte="villeOuverte"
            :villes
            @deplier="cadrer = { plages: $event.plages.map((p) => p.plage), entier: true }"
            @choisir="aller([$event], true)"
            @survoler="survol = $event"
          />
        </div>
        <div v-else v-show="cran !== 'bas'" id="liste">
          <div class="choix">
            <button v-if="villes.length" type="button" class="top" @click="top = true">
              Top {{ villes.length }} des villes où passer l’été
            </button>
            <select v-model="dep" aria-label="Département" @change="choisirDepartement">
              <option value="">Choisir un département</option>
              <option v-for="(nom, code) in DEPARTEMENTS" :key="code" :value="code">
                {{ nom }} ({{ code }})
              </option>
            </select>
            <div v-if="dep && visibles" class="pastilles" role="group" aria-label="Liste">
              <button type="button" :aria-pressed="classer" @click="choisirDepartement">
                Classement du département
              </button>
              <button type="button" :aria-pressed="!classer" @click="onglet = 'ecran'">
                À l’écran
              </button>
            </div>
          </div>
          <template v-if="visibles && !classer">
            <p v-if="!proches.length" class="discret">
              {{
                filtre.length
                  ? 'Aucune plage ici ne passe le filtre.'
                  : 'Aucune plage ici. Déplacez la carte.'
              }}
            </p>
            <ListePlages :entrees="proches" @choisir="aller" @survoler="survol = $event" />
          </template>
          <template v-else-if="dep">
            <div class="pastilles" role="group" aria-label="Période du classement">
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
          </template>
          <p v-else class="aide">
            Touchez une commune sur la carte, cherchez-la, ou choisissez un département.
          </p>
        </div>
      </template>
      <footer v-show="selection || cran !== 'bas'" class="discret">
        {{ couverture.faites }} communes littorales sur {{ couverture.total }} vérifiées sur source
        officielle. L’arrêté affiché sur place fait foi.
        <a href="/data/regles.csv" download="geowouafwouaf-regles.csv">
          Toutes les règles et leurs sources (tableur)</a
        >
      </footer>
    </PanneauPlages>
  </div>

  <LegendeFiltre
    v-model="filtre"
    :ouvert="panneau === 'legende'"
    :retenues="retenues.length"
    :total="plages.length"
    @update:ouvert="basculer('legende', $event)"
  />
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
  margin-top: 1rem;
  border-top: 1px solid var(--trait);
  padding-top: 0.75rem;
}
.tete {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.tete h2 {
  font-size: 1.15rem;
  font-weight: 750;
}
.tete .rond {
  margin-left: auto;
}
.choix,
#liste {
  display: grid;
  gap: 0.6rem;
}
.choix {
  min-width: 0;
}
/* La couleur du sable : la seule invitation du panneau. */
.top {
  min-height: 2.5rem;
  border: 0;
  border-radius: 12px;
  background: var(--sable);
  font-weight: 650;
}
.top:hover {
  filter: brightness(0.96);
}
.accueil {
  position: absolute;
  /* Sous les deux boutons de zoom. */
  top: 6.75rem;
  right: 1rem;
  width: 2.5rem;
  height: 2.5rem;
  border: 0;
  border-radius: 12px;
  padding: 0;
  background: var(--fond);
  box-shadow: var(--ombre);
}
.accueil:hover {
  background: var(--creux);
}
.accueil svg {
  display: block;
  width: 1.25rem;
  margin: auto;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.25;
  stroke-linecap: round;
  stroke-linejoin: round;
}
/* Tous les réglages de la carte à droite : ils ne bougent pas quand la colonne se replie. */
.fond {
  position: absolute;
  right: 1rem;
  bottom: 2.25rem;
  display: flex;
  align-items: flex-end;
  width: 5.25rem;
  height: 5.25rem;
  overflow: hidden;
  border: 3px solid var(--fond);
  border-radius: 16px;
  padding: 0;
  background: url('/fond-plan.jpg') center / cover;
  box-shadow: var(--ombre);
  transition: transform 0.15s;
}
.fond.photo {
  background-image: url('/fond-photo.jpg');
}
.fond:hover {
  transform: scale(1.04);
}
.fond span {
  width: 100%;
  padding: 0.9rem 0 0.2rem;
  background: linear-gradient(transparent, rgb(255 255 255 / 92%) 55%);
  font-size: 0.8rem;
  font-weight: 700;
  line-height: 1.2;
}
.fond.photo span {
  background: linear-gradient(transparent, rgb(0 0 0 / 65%));
  color: #fff;
}
@media (max-width: 800px) {
  .colonne {
    display: contents;
  }
  /* La carte passe entre la recherche et les boutons du dessous. */
  header {
    position: fixed;
    z-index: 2;
    inset: 0.5rem 0.5rem auto;
    grid-template-columns: auto 1fr auto;
    gap: 0.5rem 0.4rem;
    padding: 0;
    background: none;
    box-shadow: none;
    pointer-events: none;
  }
  header::before {
    content: '';
    grid-area: 1 / 1 / 2 / -1;
    border-radius: 16px;
    background: var(--fond);
    box-shadow: var(--ombre);
    pointer-events: auto;
  }
  header > * {
    pointer-events: auto;
  }
  header > .marque {
    grid-area: 1 / 1;
    margin: 0.3rem 0 0.3rem 0.5rem;
  }
  header > form {
    position: static;
    grid-area: 1 / 2;
    align-self: center;
  }
  header > .autour {
    grid-area: 1 / 3;
    align-self: center;
    margin-right: 0.3rem;
  }
  form input {
    border-color: transparent;
    padding-inline: 0.4rem;
  }
  .resultats {
    inset: 3.75rem 0 auto;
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
  header > [role='alert'] {
    border-radius: 12px;
    padding: 0.6rem 0.8rem;
    background: var(--fond);
    box-shadow: var(--ombre);
  }
  .accueil {
    top: auto;
    right: 0.5rem;
    bottom: calc(var(--bas) + 5rem);
    width: 3rem;
    height: 3rem;
    transition: bottom 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .fond {
    right: 0.5rem;
    bottom: calc(var(--bas) + 1.6rem);
    width: 3rem;
    height: 3rem;
    border-width: 2px;
    border-radius: 12px;
    transition: bottom 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .fond span {
    padding: 0.5rem 0 0.1rem;
    font-size: 0.65rem;
  }
}
</style>
