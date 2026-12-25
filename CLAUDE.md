# GeoWouafWouaf

Carte des plages de France et règles d'accès pour les chiens. Tout est en français : interface, code, commits.
Commandes, sources des plages et publication : [README.md](README.md). Preuve et écriture des règles : [PROTOCOLE.md](PROTOCOLE.md).

## À ne pas casser

- **Une règle non lue dans une source ne s'écrit pas.** Chaque règle garde son `url`, chaque source officielle son `extrait`.
  Un doute se dit (`indicatif`, `note`), il ne se comble pas.
- Modifier une règle retire `reluLe` : la seconde lecture ne vaut plus.
- `public/data/regles.json` et `regles.csv` sont compilés : modifier `referentiel/*.json`, puis `npm run referentiel`.
- `empreintes.json` ne se valide (`npm run sources -- valider`) qu'une fois les fiches concernées revues.
- Lecture automatique des sites : respecter `robots.txt` (`scripts/robots.ts`), ne contourner ni captcha ni blocage.
  Ouvrir la page dans un navigateur ou laisser la main à l'utilisateur.

## Où est quoi

- `src/regles.ts` : types et calcul du statut. La première règle applicable gagne ; `implicite` = silence du texte ;
  une condition ou une portion donne « variable ».
- `src/doublons.ts` : retire au chargement les points que répète un polygone de mêmes règles.
- `src/ete.ts` + `scripts/top.ts` : classement de l'été. Le site recalcule les heures et masque une plage dont la règle a fermé ;
  `npm run referentiel` échoue alors, lancer `npm run top`.
- `src/portions.ts` : découpe une plage entre les deux points `entre`.
- `src/App.vue` : état et assemblage. `CartePlages.vue` : OpenLayers seul, sans règle métier.
- `PanneauPlages.vue` + `src/tiroir.ts` : colonne sur ordinateur, panneau à trois crans sur téléphone.
- `src/memoire.ts` : tout réglage gardé dans le navigateur passe par là, avec un contrôle de validité.

## Interface

- Une seule limite, 800 px, écrite dans les styles **et** dans `src/ecran.ts` : changer les deux.
- Sur téléphone, la carte passe sous le panneau : tout cadrage tient compte de `bas` et `basOuvert` (`marges()`).
- Les boutons de la carte sont à droite et ne dépendent pas de la colonne. Légende repliée au départ, liste dépliée.
- Un statut n'est jamais donné par la couleur seule : toujours un libellé.
- `public/_headers` limite les origines : un nouveau service externe doit y être ajouté, sinon il marche en local et pas en ligne.

## Vérifier

`npm run check` avant chaque commit. Les tests e2e utilisent des règles figées, sur ordinateur et téléphone, et le site construit.
Regarder aussi l'écran à 375 px et à 1440 px, avec l'onglet au premier plan : en arrière-plan, le fond IGN ne se charge pas.
