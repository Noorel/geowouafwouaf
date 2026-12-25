# GeoWouafWouaf

Carte des plages de France et référentiel des règles d'accès pour les chiens, selon le jour et l'heure.
Vue 3, TypeScript, OpenLayers, Vite, ESLint, Oxlint, Prettier, Vitest.

```sh
npm install
npm run dev           # développement
npm run check         # tout vérifier : référentiel, format, lint, types, tests unitaires et e2e
npm run test:unit     # Vitest
npm run test:e2e      # Playwright, une fois `npx playwright install --only-shell chromium` lancé
npm run lint          # corrige ce qui peut l'être
npm run format
npm run build
npm run referentiel   # valide referentiel/*.json, compile regles.json et le tableur regles.csv
npm run top           # refait le classement de l'été (demande les nouveaux trajets à l'IGN)
npm run sources       # signale les arrêtés et pages modifiés ou disparus depuis la dernière validation
```

## Dans l'application

- Recherche par commune ou plage, ou plages de mer les plus proches (« Autour de moi », la position reste dans le navigateur).
- Date et heure au choix, gardées d'une visite à l'autre, comme le fond, le filtre et la dernière plage.
- Département : classement de ses plages, de la plus ouverte aux chiens à la moins ouverte. Carte zoomée : liste des plages à l'écran.
- Top 50 des villes : celles où un texte officiel admet le chien sur une plage tous les soirs de juillet et août, avec
  leurs plages en détail. D'abord celles qui ont une boulangerie et un glacier à moins d'un kilomètre à pied, puis
  celles qui n'ont que l'un des deux. Commerces d'OpenStreetMap (`complements/commerces.json`), trajets de l'IGN.
- La légende, repliée au départ, sert de filtre par règle et par nature du sol. La liste se replie aussi.
- Sur téléphone : carte plein écran, panneau à faire glisser (replié, mi-hauteur, plein écran), date et légende sous deux boutons.
- L'adresse de la page (`#<identifiant>`) mène à la plage ouverte : il suffit de la copier pour la partager.

## Publier sur Cloudflare

Site statique, servi par Workers Static Assets ([wrangler.jsonc](wrangler.jsonc)).

```sh
npx wrangler login    # une seule fois
npm run deploy        # valide le référentiel, construit et publie
```

Depuis un dépôt Git relié à Cloudflare : commande de build `npm run build`, déploiement `npx wrangler deploy`.
Le nom du site se change dans `wrangler.jsonc`, les en-têtes dans `public/_headers`.

## Référentiel

- `referentiel/<insee>.json` : règles d'une commune, par plage, portion ou accès, avec leurs sources.
- `referentiel/dep-<dep>.json` : règle préfectorale, utilisée là où la commune ne dit rien.
- [PROTOCOLE.md](PROTOCOLE.md) : niveau de preuve exigé, écriture des règles, reprise de la recherche.

Une plage sans fiche est « non vérifiée ». Les arrêtés changent d'une année à l'autre : l'affichage sur place fait foi.

## Plages

`public/data/plages.json` fusionne quatre sources :

- OpenStreetMap, `natural=beach` (© contributeurs OpenStreetMap, ODbL) ;
- la liste 2026 des sites de baignade du ministère de la Santé (Licence Ouverte) ;
- les noms de plages de la BD TOPO de l'IGN (Licence Ouverte), pour les plages sans nom à moins de 150 m ;
- la nature du sol (`sol`, et `solDe` pour sa source) : OpenStreetMap d'abord, sinon l'estran de la BD TOPO.

Pour le régénérer, placer dans un dossier :

- `osm.json` : Overpass, `[out:json][timeout:250];area["ISO3166-1"="FR"][admin_level=2]->.a;nwr[natural=beach](area.a);out geom;`
- `zones.json` : Overpass, même zone, `wr[leisure~"^(swimming_area|bathing_place|beach_resort)$"]` et `wr[natural~"^(sand|shingle)$"]`, `out geom`
- `secours.json` : Overpass, même zone, `nwr[emergency~"^lifeguard"]`, `out center tags` ; sert de repère pour situer les portions, pas à l'import
- `ign.json` : WFS de la Géoplateforme, `BDTOPO_V3:detail_orographique` avec `nature='Plage'` ; propriétés `nom` (toponyme) et `insee`
- `estran.json` : même WFS, `BDTOPO_V3:zone_d_estran` en entier (pages de 2 000), propriété `nature`
- `bain.csv` : « liste des sites de baignade », jeu « Données de rapportage de la saison balnéaire » sur data.gouv.fr
- `com.geojson` : <https://etalab-datasets.geo.data.gouv.fr/contours-administratifs/latest/geojson/communes-100m.geojson.gz>

puis `npm run import:plages -- <dossier>` (une minute environ ; un second argument écrit le résultat ailleurs, pour comparer).

Ce que ces sources ne disent pas est dans `complements/plages.json`, par identifiant de plage : `nom` et `nomDe` (nom lu
sur le plan d'une ville ou dans un guide, avec son adresse), `sansChemin` (aucun chemin OpenStreetMap à moins de 120 m).
`npm run referentiel` l'applique à `plages.json` : le relancer après chaque import.

Une plage à cheval sur plusieurs communes est coupée à leur limite, à 10 m près, car chacune a sa règle. Le morceau
voisin prend l'identifiant du site de baignade déclaré à cet endroit, sinon `<identifiant>-<insee>`. Un débord de
moins de 60 m de côte reste à la commune principale.

Une plage connue par un seul point reprend la zone de sable, de galets ou de baignade située à moins de 60 m
(`approchee`). Sans zone voisine, la carte trace un cercle de 60 m en tirets : ce n'est pas l'emprise réelle.

Limites : 120 objets OpenStreetMap trop loin d'un contour communal sont écartés, surtout des atolls des
Tuamotu et des îlots de Nouvelle-Calédonie. La liste des communes littorales est déduite des contours
communaux et des sites de baignade en mer, ce n'est pas la liste juridique de la loi Littoral.
Les fonds de plan viennent de la Géoplateforme de l'IGN (Plan IGN et photographies aériennes), sans clé.
