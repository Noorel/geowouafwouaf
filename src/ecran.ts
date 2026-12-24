import { ref } from 'vue'

/** Même limite que les styles : en deçà, le panneau du bas glisse sur la carte. */
const requete = matchMedia('(max-width: 800px)')
export const etroit = ref(requete.matches)
requete.addEventListener('change', (e) => (etroit.value = e.matches))

export const hauteur = ref(window.innerHeight)
window.addEventListener('resize', () => (hauteur.value = window.innerHeight))
