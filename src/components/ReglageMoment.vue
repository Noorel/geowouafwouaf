<script setup lang="ts">
import { heure, versHeure } from '../affichage'
import { dateValide, decaler, enToutesLettres, type Moment } from '../moment'

const props = defineProps<{
  moment: Moment
  /** Vrai quand la carte suit l'heure réelle. */
  direct: boolean
  ete: Moment
}>()
const emit = defineEmits<{ choisir: [m: Moment]; maintenant: [] }>()

const HEURES = Array.from({ length: 48 }, (_, i) => i * 30)

function choisirDate(e: Event) {
  const date = (e.target as HTMLInputElement).value
  if (dateValide(date)) emit('choisir', { ...props.moment, date })
}
/** Une saisie laissée incomplète reprend la date en vigueur. */
function retablir(e: Event) {
  ;(e.target as HTMLInputElement).value = props.moment.date
}
</script>

<template>
  <section aria-label="Moment de la visite">
    <p class="lecture">
      {{ enToutesLettres(moment.date) }}, {{ heure(versHeure(moment.minutes)) }}
    </p>
    <div class="champs">
      <div class="jour">
        <button
          type="button"
          aria-label="Jour précédent"
          @click="emit('choisir', { ...moment, date: decaler(moment.date, -1) })"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 5l-7 7 7 7" /></svg>
        </button>
        <input
          type="date"
          aria-label="Date"
          min="2000-01-01"
          max="2099-12-31"
          required
          :value="moment.date"
          @change="choisirDate"
          @blur="retablir"
        />
        <button
          type="button"
          aria-label="Jour suivant"
          @click="emit('choisir', { ...moment, date: decaler(moment.date, 1) })"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 5l7 7-7 7" /></svg>
        </button>
      </div>
      <select
        aria-label="Heure"
        :value="moment.minutes"
        @change="
          emit('choisir', {
            ...moment,
            minutes: Number(($event.target as HTMLSelectElement).value),
          })
        "
      >
        <option v-for="m in HEURES" :key="m" :value="m">{{ heure(versHeure(m)) }}</option>
      </select>
    </div>
    <div class="raccourcis pastilles">
      <button type="button" :aria-pressed="direct" @click="emit('maintenant')">Maintenant</button>
      <button
        type="button"
        :aria-pressed="!direct && moment.date === ete.date && moment.minutes === ete.minutes"
        @click="emit('choisir', ete)"
      >
        En plein été
      </button>
    </div>
  </section>
</template>

<style scoped>
section {
  display: grid;
  gap: 0.6rem;
}
.lecture {
  font-weight: 700;
}
.lecture::first-letter {
  text-transform: uppercase;
}
.champs {
  display: grid;
  grid-template-columns: 1fr 6.5rem;
  gap: 0.5rem;
}
.jour {
  height: 2.75rem;
  border: 1.5px solid var(--bord);
  border-radius: 12px;
  background: var(--fond);
}
.jour {
  display: flex;
  overflow: hidden;
}
.jour:focus-within {
  border-color: var(--vert);
}
.jour button {
  width: 2.5rem;
  border: 0;
  background: none;
  color: var(--vert);
}
svg {
  display: block;
  width: 1.25rem;
  margin: auto;
  fill: none;
  stroke: currentColor;
  stroke-width: 2.5;
  stroke-linecap: round;
  stroke-linejoin: round;
}
.jour button:hover {
  background: var(--creux);
}
.jour :focus-visible {
  outline-offset: -3px;
}
input {
  flex: 1;
  min-width: 0;
  border: 0;
  background: none;
  text-align: center;
  font-variant-numeric: tabular-nums;
}
.raccourcis {
  display: flex;
  gap: 0.4rem;
}
@media (max-width: 800px) {
  section {
    grid-template-columns: 1fr auto;
    gap: 0.4rem 0.5rem;
    align-items: center;
  }
  .champs {
    grid-column: 1 / -1;
    grid-row: 1;
  }
  .lecture {
    font-size: 0.875rem;
  }
  .raccourcis button {
    padding: 0 0.7rem;
    font-size: 0.8rem;
  }
}
</style>
