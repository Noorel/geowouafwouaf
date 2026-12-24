<script setup lang="ts">
import { computed, ref } from 'vue'
import { etroit } from '../ecran'
import { accrocher, type Cran, type Hauteurs } from '../tiroir'

/** Colonne sur grand écran ; sur téléphone, panneau à faire glisser par son en-tête (`.tete`). */
const props = defineProps<{ hauteurs: Hauteurs }>()
const cran = defineModel<Cran>('cran', { required: true })

const depart = ref<number | null>(null)
const dy = ref(0)
const glisse = computed(() => Math.abs(dy.value) > 6)
const style = computed(() => {
  if (!etroit.value) return {}
  const { bas, haut } = props.hauteurs
  const h = props.hauteurs[cran.value] + (glisse.value ? dy.value : 0)
  return { height: `${Math.min(haut, Math.max(bas, h))}px` }
})

/** Un glissé se termine aussi par un clic, à ne pas prendre pour un appui sur la poignée. */
let vientDeGlisser = false
function filtrerClic(e: MouseEvent) {
  if (vientDeGlisser) e.stopPropagation()
  vientDeGlisser = false
}

function saisir(e: PointerEvent) {
  vientDeGlisser = false
  const cible = e.target as Element
  if (!etroit.value || !e.isPrimary || !cible.closest('.poignee, .tete')) return
  if (cible.closest('a, button:not(.poignee)')) return
  depart.value = e.clientY
  // Capturé dès l'appui : un geste rapide sort du panneau avant le premier mouvement.
  cible.setPointerCapture(e.pointerId)
}
function glisser(e: PointerEvent) {
  if (depart.value === null) return
  dy.value = depart.value - e.clientY
}
function lacher(e: PointerEvent) {
  if (glisse.value && e.type === 'pointerup')
    cran.value = accrocher(cran.value, dy.value, props.hauteurs)
  vientDeGlisser = glisse.value
  depart.value = null
  dy.value = 0
}
</script>

<template>
  <aside
    class="carton"
    :class="{ glisse }"
    :style
    aria-label="Plages"
    @pointerdown="saisir"
    @pointermove="glisser"
    @pointerup="lacher"
    @pointercancel="lacher"
    @click.capture="filtrerClic"
  >
    <button
      v-if="etroit"
      type="button"
      class="poignee"
      :aria-label="cran === 'bas' ? 'Déplier le panneau' : 'Replier le panneau'"
      :aria-expanded="cran !== 'bas'"
      @click="cran = cran === 'mi' ? 'bas' : 'mi'"
    ></button>
    <div class="contenu" :class="{ plie: cran === 'bas' }"><slot /></div>
  </aside>
</template>

<style scoped>
aside {
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.contenu {
  flex: 1;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 0 1rem 1rem;
  scrollbar-width: thin;
}
/* L'en-tête reste en vue pendant le défilement. */
.contenu :deep(.tete) {
  position: sticky;
  z-index: 1;
  top: 0;
  margin: 0 -1rem;
  padding: 0.9rem 1rem 0.6rem;
  background: var(--fond);
}
/* Replié, il ne reste que l'en-tête. */
.plie {
  overflow: hidden;
  padding-bottom: 0.3rem;
}
@media (max-width: 800px) {
  aside {
    position: fixed;
    z-index: 1;
    inset: auto 0 0;
    border-radius: 20px 20px 0 0;
    transition: height 0.28s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  .glisse {
    transition: none;
    user-select: none;
  }
  .poignee {
    flex: none;
    height: 1.5rem;
    border: 0;
    padding: 0;
    background: none;
    touch-action: none;
  }
  .poignee::before {
    content: '';
    display: block;
    width: 2.75rem;
    height: 5px;
    margin: auto;
    border-radius: 5px;
    background: var(--bord);
  }
  .poignee:focus-visible {
    outline-offset: -4px;
  }
  .contenu :deep(.tete) {
    padding-top: 0;
    touch-action: none;
  }
}
</style>
