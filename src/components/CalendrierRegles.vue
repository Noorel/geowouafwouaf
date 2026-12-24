<script setup lang="ts">
import { computed, onMounted, useTemplateRef, watch } from 'vue'
import { DEBUTS_MOIS, STATUTS, versHeure, versJour } from '../affichage'
import type { Instant, Resultat } from '../regles'

/** L'année en largeur, la journée en hauteur : une case par jour et par demi-heure. */
const JOURS = 366
const PAS = 48

const props = defineProps<{ statut: (t: Instant) => Resultat }>()
const rang = defineModel<number>('rang', { required: true })
const minutes = defineModel<number>('minutes', { required: true })
const toile = useTemplateRef('toile')

function dessiner() {
  const ctx = toile.value?.getContext('2d')
  if (!ctx) return
  for (let j = 0; j < JOURS; j++)
    for (let h = 0; h < PAS; h++) {
      ctx.fillStyle = STATUTS[props.statut({ jour: versJour(j), heure: versHeure(h * 30) })].couleur
      ctx.fillRect(j, h, 1, 1)
    }
}
onMounted(dessiner)
watch(() => props.statut, dessiner)

function choisir(e: PointerEvent) {
  if (e.type === 'pointermove' && !e.buttons) return
  const { left, top, width, height } = toile.value!.getBoundingClientRect()
  const part = (v: number, n: number) => Math.min(n - 1, Math.max(0, Math.floor(v * n)))
  rang.value = part((e.clientX - left) / width, JOURS)
  minutes.value = part((e.clientY - top) / height, PAS) * 30
}

const repere = computed(() => ({
  left: `${((rang.value + 0.5) / JOURS) * 100}%`,
  top: `${(minutes.value / 1440) * 100}%`,
}))
</script>

<template>
  <!-- Doublon visuel des règles écrites et des curseurs, inutile au lecteur d'écran. -->
  <div class="calendrier" aria-hidden="true">
    <div class="heures"><span>0 h</span><span>12 h</span><span>24 h</span></div>
    <div class="grille" @pointerdown="choisir" @pointermove="choisir">
      <canvas ref="toile" :width="JOURS" :height="PAS"></canvas>
      <i v-for="m in DEBUTS_MOIS.slice(1)" :key="m.nom" :style="{ left: `${m.position * 100}%` }" />
      <b :style="repere"></b>
    </div>
    <div class="mois">
      <span v-for="m in DEBUTS_MOIS" :key="m.nom">{{ m.nom[0]!.toUpperCase() }}</span>
    </div>
  </div>
</template>

<style scoped>
.calendrier {
  display: grid;
  grid-template-columns: auto 1fr;
  gap: 0.3rem 0.5rem;
  margin: 0.4rem 0 1rem;
  color: var(--discret);
  font-size: 0.75rem;
}
.heures {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  text-align: right;
}
.grille {
  position: relative;
  height: 8rem;
  cursor: crosshair;
  touch-action: none;
}
canvas {
  width: 100%;
  height: 100%;
  border-radius: 8px;
  image-rendering: pixelated;
}
i {
  position: absolute;
  inset-block: 0;
  width: 1px;
  background: rgb(255 255 255 / 30%);
}
b {
  position: absolute;
  width: 14px;
  height: 14px;
  margin: -7px;
  border: 3px solid #fff;
  border-radius: 50%;
  background: var(--encre);
  box-shadow: 0 1px 4px rgb(0 0 0 / 45%);
}
.mois {
  grid-column: 2;
  display: grid;
  grid-template-columns: repeat(12, 1fr);
  text-align: center;
}
</style>
