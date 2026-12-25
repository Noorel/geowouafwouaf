<script setup lang="ts">
import { nextTick, onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue'
import OlMap from 'ol/Map'
import View from 'ol/View'
import type { FeatureLike } from 'ol/Feature'
import Feature from 'ol/Feature'
import { defaults as controles } from 'ol/control/defaults'
import { defaults as interactions } from 'ol/interaction/defaults'
import { getCenter, createEmpty, extend } from 'ol/extent'
import type Geometry from 'ol/geom/Geometry'
import Circle from 'ol/geom/Circle'
import Point from 'ol/geom/Point'
import TileLayer from 'ol/layer/Tile'
import VectorLayer from 'ol/layer/Vector'
import { getPointResolution, transformExtent } from 'ol/proj'
import XYZ from 'ol/source/XYZ'
import VectorSource from 'ol/source/Vector'
import { Circle as CircleStyle, Fill, Icon, Stroke, Style, Text } from 'ol/style'
import { STATUTS } from '../affichage'
import { RAYON } from '../doublons'
import type { Resultat } from '../regles'
import { carreau, SOLS, type Sol } from '../sol'

const props = defineProps<{
  plages: Feature[]
  communes: Feature[]
  /** Portions situées de plages : `plage` porte la plage entière. */
  portions: Feature[]
  /** Accès numérotés : `nom`, `plage`, et `zone` si une règle les cite. */
  acces: Feature[]
  statutPortion: (f: FeatureLike) => Resultat
  statut: (f: FeatureLike) => Resultat
  /** Faux pour un morceau de plage que le filtre écarte. */
  montre: (plage: Feature, r: Resultat) => boolean
  statutCommune: (f: FeatureLike) => Resultat
  selection: Feature | null
  fond: 'plan' | 'photo'
  /** Plages à cadrer après une recherche ; `entier` montre tout, même de loin. */
  cadrer: { plages: Feature[]; entier?: boolean }
  /** Plages à mettre en avant, survolées dans la liste. */
  survol: Feature[]
  /** Pixels couverts en bas par le panneau, maintenant et une fois ouvert. */
  bas: number
  basOuvert: number
}>()
const emit = defineEmits<{
  choisir: [f: Feature | null]
  commune: [insee: string]
  /** Plages à l'écran, ou null tant que la carte montre les communes. */
  visibles: [fs: Feature[] | null]
}>()

/** [x, y, résolution], pour retrouver la carte où on l'a laissée. */
const position = defineModel<number[] | null>('vue', { required: true })

/** Au-delà de cette résolution (m/pixel) on montre les communes, en deçà l'emprise des plages. */
const SEUIL = 60
const cible = useTemplateRef('cible')
function ign(couche: string, format: string) {
  return new TileLayer({
    className: `fond-${format}`,
    source: new XYZ({
      url:
        'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&STYLE=normal' +
        `&TILEMATRIXSET=PM&LAYER=${couche}&FORMAT=image/${format}` +
        '&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}',
      maxZoom: 19,
      attributions: '© <a href="https://geoservices.ign.fr/">IGN</a>',
    }),
  })
}
const plan = ign('GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2', 'png')
const photo = ign('ORTHOIMAGERY.ORTHOPHOTOS', 'jpeg')

const sourcePlages = new VectorSource({
  attributions:
    'Plages © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>, ministère de la Santé',
})
const sourceCommunes = new VectorSource()
const sourcePortions = new VectorSource()
const sourceAcces = new VectorSource()

/** En deçà de cette résolution, une plage est assez large pour qu'on lise le motif de son sol. */
const SEUIL_MOTIF = 12
/** En deçà, tous les accès numérotés s'affichent, et plus seulement ceux que cite une règle. */
const SEUIL_ACCES = 5

/** OpenLayers dessine les motifs en pixels de l'écran : sans cela, ils rétrécissent sur un écran fin. */
const DENSITE = 2 ** Math.round(Math.log2(Math.max(1, window.devicePixelRatio)))
const pinceau = document.createElement('canvas').getContext('2d')!

function styles(epaisseur: number, tirets?: number[], sol?: Sol) {
  // Le non vérifié reste en retrait pour laisser ressortir les règles connues.
  const voile = (k: string) => (k === 'inconnu' ? '40' : '99')
  return Object.fromEntries(
    Object.entries(STATUTS).map(([k, { couleur }]) => [
      k,
      new Style({
        fill: new Fill({
          color: sol
            ? pinceau.createPattern(carreau(sol, couleur + voile(k), DENSITE), 'repeat')!
            : couleur + voile(k),
        }),
        stroke: new Stroke({ color: couleur, width: epaisseur, lineDash: tirets }),
        geometry: (f) => {
          const g = f.getGeometry()
          if (!(g instanceof Point)) return g as Geometry
          const [x, y] = g.getCoordinates() as [number, number]
          return new Circle([x, y], RAYON / getPointResolution('EPSG:3857', 1, [x, y]))
        },
      }),
    ]),
  ) as Record<Resultat, Style>
}
/** Styles sans motif, puis un jeu par nature de sol. */
const parSol = (epaisseur: number, tirets?: number[]) => {
  const uni = styles(epaisseur, tirets)
  const motifs = Object.fromEntries(
    Object.keys(SOLS).map((k) => [k, styles(epaisseur, tirets, k as Sol)]),
  )
  return (f: FeatureLike, resolution: number) =>
    (resolution <= SEUIL_MOTIF && motifs[f.get('sol')]) || uni
}
const net = parSol(3)
const approche = parSol(2, [6, 5])
const choisi = parSol(6)
const contour = styles(0.75)
// Vues de loin, les communes sans règle ne doivent pas couvrir la carte de gris.
contour.inconnu.getStroke()!.setColor(STATUTS.inconnu.couleur + '66')
contour.inconnu.getFill()!.setColor(STATUTS.inconnu.couleur + '26')
/** Liseré blanc sous le contour : la zone se détache du plan comme de la photo. */
const lisere = new Style({
  stroke: new Stroke({ color: '#fff', width: 7 }),
  geometry: contour.inconnu.getGeometryFunction(),
})
const etiquette = new Style({
  text: new Text({
    font: '650 13px "Bricolage Grotesque Variable", system-ui, sans-serif',
    fill: new Fill({ color: '#12302a' }),
    stroke: new Stroke({ color: '#fff', width: 4 }),
    overflow: true,
  }),
})
/** L'épingle du logo, pointe posée sur la plage choisie. */
const epingle = new Style({
  image: new Icon({ src: '/logo.webp', height: 84, anchor: [0.5, 1], declutterMode: 'none' }),
})

const coucheCommunes = new VectorLayer({
  source: sourceCommunes,
  minResolution: SEUIL,
  // À l'échelle du pays, les communes sans règle ne feraient que tacheter la carte.
  style: (f, resolution) => {
    const s = props.statutCommune(f)
    return s === 'inconnu' && resolution > 1000 ? undefined : contour[s]
  },
})
const couchePlages = new VectorLayer({
  className: 'plages',
  source: sourcePlages,
  maxResolution: SEUIL,
  declutter: true,
  style: (f, resolution) => {
    const s = props.statut(f)
    if (f === props.selection) return [lisere, choisi(f, resolution)[s]]
    const flou = f.get('approchee') || f.getGeometry()!.getType() === 'Point'
    const jeu = props.survol.includes(f as Feature) ? choisi : flou ? approche : net
    const zone = jeu(f, resolution)[s]
    const trace = f.get('enNom') || !props.montre(f as Feature, s) ? [] : [lisere, zone]
    if (resolution > 12 || !f.get('nom')) return trace
    etiquette.getText()!.setText(f.get('nom'))
    return [...trace, etiquette]
  },
})

type Anneau = [number, number][]
/** Sous une portion, efface la couleur du reste de la plage : sinon les deux se mélangent. */
const trou = new Style({
  // Avant le tracé de la portion ; les deux couches partagent un canevas à part du fond de carte.
  zIndex: -1,
  renderer: (points, { context, pixelRatio }) => {
    const c = context as CanvasRenderingContext2D
    c.save()
    c.globalCompositeOperation = 'destination-out'
    c.beginPath()
    const formes = points as unknown as Anneau[] | Anneau[][]
    // Un polygone est une liste d'anneaux ; un multipolygone, une liste de polygones.
    const anneaux = (Array.isArray(formes[0]?.[0]?.[0]) ? formes.flat() : formes) as Anneau[]
    for (const anneau of anneaux) {
      anneau.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
      c.closePath()
    }
    c.fill('evenodd')
    // Le contour de la plage déborde de moitié, liseré compris.
    c.lineWidth = 8 * pixelRatio
    c.stroke()
    c.restore()
  },
  hitDetectionRenderer: () => {},
})
const couchePortions = new VectorLayer({
  className: 'plages',
  source: sourcePortions,
  maxResolution: SEUIL,
  style: (f, resolution) => {
    const [plage, s] = [f.get('plage') as Feature, props.statutPortion(f)]
    return props.montre(plage, s) ? [trou, lisere, net(plage, resolution)[s]] : trou
  },
})

/** Panneau numéroté planté au débouché de l'accès. */
function panneau(fond: string, encre: string, taille: number, dessous = false) {
  return new Style({
    image: new CircleStyle({
      radius: taille / 3.5,
      fill: new Fill({ color: fond }),
      stroke: new Stroke({ color: encre, width: 1.5 }),
      declutterMode: 'obstacle',
    }),
    text: new Text({
      font: `700 ${taille}px "Bricolage Grotesque Variable", system-ui, sans-serif`,
      fill: new Fill({ color: encre }),
      backgroundFill: new Fill({ color: fond }),
      backgroundStroke: new Stroke({ color: encre, width: 1.5 }),
      padding: [3, 5, 2, 5],
      offsetY: dessous ? taille + 8 : -taille - 6,
    }),
  })
}
const voisin = panneau('#fff', '#12302a', 11)
// Sous la plage : l'épingle, au-dessus, les masquerait.
const cites = Object.fromEntries(
  Object.entries(STATUTS).map(([k, { couleur }]) => [k, panneau(couleur, '#fff', 16, true)]),
) as Record<Resultat, Style>
// Deux numéros se gênent : celui que cite la règle reste.
for (const s of Object.values(cites)) s.setZIndex(1)

const coucheAcces = new VectorLayer({
  source: sourceAcces,
  maxResolution: 20,
  declutter: true,
  style: (f, resolution) => {
    const cite = f.get('zone')
    if (!cite && resolution > SEUIL_ACCES) return
    const s = cite ? cites[props.statutPortion(f)] : voisin
    s.getText()!.setText(f.get('nom'))
    return s
  },
})

/** Au-dessus de tout : une portion colorée ne doit pas couvrir l'épingle. */
const coucheEpingle = new VectorLayer({
  source: new VectorSource(),
  maxResolution: SEUIL,
  style: epingle,
})
watch(
  () => props.selection,
  (f) => {
    const source = coucheEpingle.getSource()!
    source.clear()
    if (!f) return
    const pointe = new Point(getCenter(f.getGeometry()!.getExtent()))
    source.addFeature(new Feature({ geometry: pointe, plage: f }))
  },
  { immediate: true },
)

/** Place prise par les panneaux posés sur la carte : haut, droite, bas, gauche. */
const marges = (bas = props.bas) =>
  window.innerWidth > 800 ? [40, 60, 80, 420] : [120, 30, bas + 30, 30]

let carte: OlMap | undefined

/** Remonte la carte si le panneau qui s'ouvre vient couvrir le point touché. */
function degager([x, y]: [number, number]) {
  const [largeur, hauteur] = carte!.getSize()!
  const libre = hauteur! - props.bas
  if (y < libre - 40) return
  const centre = carte!.getCoordinateFromPixel([largeur! / 2, hauteur! / 2 + y - libre / 2 - 60])
  carte!
    .getView()
    .animate({ center: [carte!.getCoordinateFromPixel([x, y])[0]!, centre[1]!], duration: 300 })
}

function signaler() {
  const [vue, taille] = [carte?.getView(), carte?.getSize()]
  if (!vue || !taille) return
  if (vue.getResolution()! >= SEUIL) return emit('visibles', null)
  const [haut, droite, bas, gauche] = marges() as [number, number, number, number]
  const [x1, y1] = carte!.getCoordinateFromPixel([gauche, taille[1]! - bas]) ?? []
  const [x2, y2] = carte!.getCoordinateFromPixel([taille[0]! - droite, haut]) ?? []
  if (x1 === undefined || x2 === undefined) return
  emit('visibles', sourcePlages.getFeaturesInExtent([x1, y1!, x2, y2!]))
}

/** Cadre la France métropolitaine. */
function franceEntiere(duration = 0) {
  carte!.getView().fit(transformExtent([-5.2, 41.3, 9.6, 51.2], 'EPSG:4326', 'EPSG:3857'), {
    padding: marges(),
    duration,
  })
}
defineExpose({ franceEntiere })

onMounted(() => {
  carte = new OlMap({
    target: cible.value!,
    controls: controles({ attributionOptions: { collapsible: true, collapsed: false } }),
    // La carte est focalisable au clavier : sans ceci, la molette n'agirait qu'après un clic.
    interactions: interactions({ onFocusOnly: false }),
    layers: [plan, photo, coucheCommunes, couchePlages, couchePortions, coucheAcces, coucheEpingle],
    view: new View({ center: [0, 0], zoom: 6, minZoom: 4, maxZoom: 19 }),
  })
  const vue = carte.getView()
  if (position.value) {
    const [x, y, resolution] = position.value as [number, number, number]
    vue.setCenter([x, y])
    vue.setResolution(resolution)
  } else franceEntiere()
  carte.on('moveend', () => {
    position.value = [...vue.getCenter()!, vue.getResolution()!]
    signaler()
  })
  carte.on('click', (e) => {
    const f = carte!.forEachFeatureAtPixel(e.pixel, (f) => f as Feature, { hitTolerance: 6 })
    if (f && sourceCommunes.hasFeature(f)) emit('commune', f.get('insee'))
    else {
      const plage: Feature | null = f?.get('plage') ?? f ?? null
      emit('choisir', plage)
      if (plage) nextTick(() => degager(e.pixel as [number, number]))
    }
  })
  carte.on('pointermove', (e) => {
    if (!e.dragging)
      cible.value!.style.cursor = carte!.hasFeatureAtPixel(e.pixel, { hitTolerance: 6 })
        ? 'pointer'
        : ''
  })
})
onBeforeUnmount(() => carte?.setTarget())

for (const [source, liste] of [
  [sourcePlages, () => props.plages],
  [sourceCommunes, () => props.communes],
  [sourcePortions, () => props.portions],
  [sourceAcces, () => props.acces],
] as const)
  watch(
    liste,
    (fs) => {
      source.clear()
      source.addFeatures(fs)
      signaler()
    },
    { immediate: true },
  )
watch(
  () => props.fond,
  (f) => {
    plan.setVisible(f === 'plan')
    photo.setVisible(f === 'photo')
  },
  { immediate: true },
)
watch([() => props.statut, () => props.montre, () => props.selection, () => props.survol], () => {
  couchePlages.changed()
  coucheCommunes.changed()
  couchePortions.changed()
  coucheAcces.changed()
})
// Le panneau replié découvre des plages : la liste suit.
watch(() => props.bas, signaler, { flush: 'post' })
watch(
  () => props.cadrer,
  ({ plages: p, entier }) => {
    const vue = carte?.getView()
    if (!p.length || !vue) return
    const e = createEmpty()
    for (const f of p) extend(e, f.getGeometry()!.getExtent())
    if (entier || vue.getResolutionForExtent(e) < SEUIL * 0.8)
      return vue.fit(e, { padding: marges(props.basOuvert), maxZoom: 16, duration: 400 })
    // Commune trop étendue pour montrer ses plages d'un coup : on va à la plus centrale.
    const [x, y] = getCenter(e) as [number, number]
    const ecart = (c: number[]) => Math.hypot(c[0]! - x, c[1]! - y)
    const centres = p.map((f) => getCenter(f.getGeometry()!.getExtent()))
    vue.animate({
      center: centres.reduce((a, b) => (ecart(b) < ecart(a) ? b : a)),
      resolution: SEUIL * 0.6,
      duration: 400,
    })
  },
  { flush: 'post' },
)
</script>

<template>
  <div
    ref="cible"
    class="carte"
    tabindex="0"
    role="application"
    aria-label="Carte des plages. Utilisez la recherche pour choisir une plage au clavier."
  ></div>
</template>

<style scoped>
.carte {
  width: 100%;
  height: 100%;
}
/* Fond adouci : les zones colorées doivent porter l'information. */
.carte :deep(.fond-png) {
  filter: saturate(0.65) brightness(1.04);
}
.carte :deep(.ol-zoom) {
  inset: 1rem 1rem auto auto;
  display: grid;
  gap: 1px;
  overflow: hidden;
  border-radius: 12px;
  padding: 0;
  background: var(--trait);
  box-shadow: var(--ombre);
}
.carte :deep(.ol-zoom button) {
  width: 2.5rem;
  height: 2.5rem;
  margin: 0;
  border-radius: 0;
  background: #fff;
  color: var(--encre);
  font-size: 1.25rem;
}
.carte :deep(.ol-attribution) {
  right: 0;
  bottom: 0;
  border-radius: 8px 0 0;
  font-size: 0.7rem;
}
@media (max-width: 800px) {
  .carte :deep(.ol-attribution) {
    bottom: var(--bas);
    font-size: min(0.65rem, 2.6vw);
    white-space: nowrap;
    transition: bottom 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  /* On zoome avec les doigts : les boutons prendraient la place de la carte. */
  .carte :deep(.ol-zoom) {
    display: none;
  }
}
</style>
