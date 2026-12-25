# Protocole de recherche : chiens sur les plages

Une fiche par commune, `referentiel/<insee>.json`, et une par département, `referentiel/dep-<dep>.json`.
Les types exacts sont dans [src/regles.ts](src/regles.ts).

## Preuve

- **On ne devine jamais.** Une règle n'est écrite que si elle a été lue dans une source ouverte, pas dans
  un simple résumé de moteur de recherche. L'`url` est celle de la page ou du PDF réellement lu.
- `verifie` : arrêté municipal, site de la mairie (ou bulletin, panneau publié par elle), préfecture. Il faut un
  `extrait` : au plus une quinzaine de mots cités, ou un résumé fidèle.
- `indicatif` : office de tourisme, intercommunalité, département, gestionnaire d'espace naturel, profil de baignade,
  guide touristique édité (Petit Futé, Routard, Michelin…), presse locale, ou texte officiel visiblement dépassé.
  La page doit nommer la commune ou la plage. Le `titre` commence par le nom de l'éditeur.
- Blogs, comparateurs et cartes participatives (OpenStreetMap compris) : jamais seuls. Il en faut deux, indépendants
  et concordants (pas la même phrase recopiée), et les deux figurent dans `sources`.
- `introuvable` : cherché sans succès. `regles: []`, `zones: []`, et la `note` dit ce qui a été cherché.
- Sources contradictoires : garder l'officielle la plus récente et le dire dans `note`.
- `date` est la date du texte. Un arrêté sans année connue n'a pas de `date`.

## Écriture des règles

- La première règle applicable l'emporte : écrire de la plus précise à la plus générale.
- « Interdits du 15/06 au 15/09 de 9 h à 20 h, sinon tenus en laisse » devient :
  `[{"statut":"interdit","du":"06-15","au":"09-15","de":"09:00","a":"20:00"},{"statut":"laisse"}]`
- Texte muet hors période : finir par `{"statut":"autorise","implicite":true}`. Si le texte impose la laisse sur
  la voie publique ou les plages, finir par `laisse`.
- Dates relatives (« vacances de Pâques », « juillet et août ») : convertir si c'est exact, sinon `condition`.
- `condition` : tout ce que la date et l'heure ne disent pas (marée, chiens de moins de 5 kg, secteur surveillé).
- Les chiens guides ou d'assistance sont admis par la loi : ne pas créer de règle pour eux.

## Plages et accès

- `regles` au niveau commune : ce qui vaut pour toute plage non citée. Vide si le texte ne vise que des plages nommées.
- `zones` : une par plage, portion ou accès cité. `nom` reprend le libellé du texte.
- `plages` ne reçoit un identifiant que si la correspondance est certaine (même nom, ou position sans ambiguïté).
  Sinon `[]` : la zone reste affichée au niveau de la commune.
- Portion de plage ou accès particulier : `"partielle": true`, limites exactes dans `nom` ou `note`.

- Situer une portion : `entre` donne ses deux bouts le long de la côte, `[[lon, lat], [lon, lat]]`, et `repere` dit d'où ils
  viennent (« poste de secours, OpenStreetMap ; 150 m de chaque côté selon l'arrêté »). La carte coupe la plage entre les
  deux. Un bout sans repère vérifiable : pas de `entre`, la fiche dit que les limites ne sont pas situées.

- Accès numérotés : `acces` (commune) situe chaque numéro au débouché d'un vrai chemin, `accesDe` dit d'après quoi, et
  `acces` (zone) liste ceux que cite la règle. Numéro contredit ou introuvable : ne pas l'afficher, le dire dans `note`.
- `plans` : plans des plages publiés par la ville ou l'office de tourisme, ouverts et regardés avant d'être ajoutés.

## Seconde lecture

Chaque fiche est relue par une personne ou un agent qui n'a pas fait la première recherche.

1. Prendre seulement le nom de la commune et les `url`, rouvrir les sources et noter les règles **avant** de regarder la fiche.
2. Chercher si un arrêté plus récent abroge ou remplace celui de la fiche.
3. Comparer statut, dates, heures, plages et portions, puis identifiants de plages.
4. Tout concorde : ajouter `reluLe`. Écart : le texte tranche ; corriger, le dire dans `note`, puis ajouter `reluLe`.
5. Source illisible ou doute qui reste : pas de `reluLe`, et passer en `indicatif` si la preuve ne tient pas.

## Reprise

`npm run referentiel -- a-faire 29` liste les communes littorales du Finistère sans fiche ;
`npm run referentiel` valide tout et recompile. Refaire chaque printemps : les arrêtés changent.
