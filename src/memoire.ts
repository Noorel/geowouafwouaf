import { ref, watch, type Ref } from 'vue'

/** Réglage conservé par le navigateur. Une valeur illisible ou d'un ancien format est ignorée. */
export function memoire<T>(cle: string, defaut: T, valide: (v: unknown) => boolean): Ref<T> {
  const nom = `geowouafwouaf.${cle}`
  let depart = defaut
  try {
    const lue: unknown = JSON.parse(localStorage.getItem(nom) ?? 'null')
    if (lue !== null && valide(lue)) depart = lue as T
  } catch {
    // Stockage bloqué ou contenu abîmé : on garde la valeur par défaut.
  }
  const valeur = ref(depart) as Ref<T>
  watch(valeur, (v) => {
    try {
      if (v === null) localStorage.removeItem(nom)
      else localStorage.setItem(nom, JSON.stringify(v))
    } catch {
      // Stockage bloqué ou plein : le réglage vaut pour cette visite.
    }
  })
  return valeur
}
