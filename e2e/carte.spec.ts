import { expect, test as base, type Page } from '@playwright/test'
import type { Referentiel } from '../src/regles'

const ARRETE = 'https://mairie.example/arrete-2026.pdf'

/** Règles figées : les tests ne doivent pas dépendre des fiches, qui changent chaque année. */
const REGLES: Referentiel = {
  departements: {},
  communes: {
    '64024': {
      insee: '64024',
      nom: 'Anglet',
      fiabilite: 'verifie',
      verifieLe: '2026-12-24',
      regles: [
        { statut: 'laisse', du: '06-15', au: '09-15', de: '19:00', a: '10:00', source: ARRETE },
        { statut: 'interdit', du: '06-15', au: '09-15', source: ARRETE },
        { statut: 'autorise', implicite: true, source: ARRETE },
      ],
      zones: [],
      sources: [{ type: 'arrete', url: ARRETE, titre: 'Arrêté de test', date: '2026-06-03', extrait: 'Texte cité' }], // prettier-ignore
    },
  },
}
const commerce = (nom: string, m: number) => ({ nom, osm: 'node/1', m })
const top = (id: string) => ({ id, boulangerie: commerce('Au Bon Pain', 140), glacier: commerce('Le Cornet', 90) }) // prettier-ignore
/** Marinella, puis une plage inconnue, qui ne doit pas compter. */
const TOP = { plages: [top('w183134275'), top('absente')] }
const TUILE = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64',
)

/** Niveaux de zoom demandés à l'IGN, seule trace visible du zoom de la carte. */
const test = base.extend<{ zooms: number[] }>({
  zooms: [
    async ({ page }, use) => {
      const zooms: number[] = []
      await page.clock.install({ time: new Date('2026-07-15T14:00:00+02:00') })
      await page.route('**/data/regles.json', (r) => r.fulfill({ json: REGLES }))
      await page.route('**/data/top.json', (r) => r.fulfill({ json: TOP }))
      await page.route('https://data.geopf.fr/**', (r) => {
        zooms.push(Number(new URL(r.request().url()).searchParams.get('TILEMATRIX')))
        return r.fulfill({ body: TUILE, contentType: 'image/png' })
      })
      await page.goto('/')
      await expect(page.getByText(/^1 communes littorales sur \d+/)).toBeVisible()
      await expect.poll(() => zooms.length).toBeGreaterThan(0)
      await use(zooms)
    },
    { auto: true },
  ],
})

/** La légende est repliée par défaut. */
const legende = (page: Page) => page.getByRole('button', { name: /^Légende/ }).click()
/** Sur téléphone, la date et l'heure se déplient sous le moment choisi. */
async function moment(page: Page, isMobile: boolean) {
  if (isMobile) await page.getByRole('button', { name: /, \d+ h/ }).click()
}

async function ouvrir(page: Page, saisie: string) {
  await page.getByRole('searchbox').fill(saisie)
  await page.getByRole('search').getByRole('button').first().click()
}

test('la molette zoome dès l’ouverture, sans clic préalable', async ({ page, zooms, isMobile }) => {
  test.skip(isMobile, 'pas de molette sur mobile')
  const depart = Math.max(...zooms)
  await page.mouse.move(900, 300)
  await expect(async () => {
    await page.mouse.wheel(0, -300)
    expect(Math.max(...zooms)).toBeGreaterThan(depart)
  }).toPass({ timeout: 5000 })
  expect(await page.evaluate(() => document.activeElement?.tagName)).toBe('BODY')
})

test('une plage montre son statut, la fin du créneau et sa source', async ({ page }) => {
  await ouvrir(page, 'marinella anglet')
  await expect(page.getByRole('status')).toHaveText(/Interdit\s+jusqu’à 19 h/)
  await expect(page.getByRole('heading', { name: 'Du 15 juin au 15 septembre' })).toBeVisible()
  await expect(page.getByText('de 19 h à 10 h')).toBeVisible()
  const source = page.getByRole('link', { name: /Arrêté 03\/06\/2026/ })
  await expect(source).toHaveAttribute('href', ARRETE)
})

test('la fiche dit la nature du sol et sa source, la légende explique les motifs', async ({
  page,
}) => {
  await expect(page.getByRole('list', { name: 'Filtrer par sol' })).toHaveCount(0)
  await legende(page)
  await expect(page.getByRole('list', { name: 'Filtrer par sol' })).toContainText(
    'Galets ou graviers',
  )
  await ouvrir(page, 'marinella anglet')
  await expect(page.getByText(/Sable, d’après/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'OpenStreetMap' }).first()).toHaveAttribute('href', /openstreetmap\.org/) // prettier-ignore
})

test('une plage en partie interdite dit où, et trace la portion située', async ({ page }) => {
  const portion = { nom: 'Zone de baignade', partielle: true, plages: ['ID'], repere: 'poste de secours', entre: [[0, 0], [1, 1]], acces: ['66'], regles: [{ statut: 'interdit' }] } // prettier-ignore
  await page.route('**/data/regles.json', async (r) => {
    const plages = await (await page.request.get('/data/plages.json')).json()
    const f = plages.features.find((f: { properties: { insee: string; nom: string | null } }) => f.properties.insee === '64024' && /marinella/i.test(f.properties.nom ?? '')) // prettier-ignore
    const anneau = f.geometry.coordinates.flat(f.geometry.type === 'Polygon' ? 1 : 2)
    const zone = { ...portion, plages: [f.properties.id], entre: [anneau[0], anneau[anneau.length >> 1]] } // prettier-ignore
    const anglet = { ...REGLES.communes['64024'], regles: [{ statut: 'laisse' }], zones: [zone], acces: [{ nom: '66', point: anneau[0] }], accesDe: [{ titre: 'Plan de la ville', url: 'https://mairie.example/plan' }] } // prettier-ignore
    await r.fulfill({ json: { departements: {}, communes: { '64024': anglet } } })
  })
  await page.reload()
  await ouvrir(page, 'marinella anglet')
  await expect(page.getByRole('status')).toHaveText('Tenu en laisse, sauf une zone')
  const lieux = page.getByRole('list', { name: 'Selon l’endroit' })
  await expect(lieux).toContainText(/Interdit\s*Zone de baignade/)
  await expect(lieux).toContainText('d’après : poste de secours')
  await expect(lieux).toContainText(/Tenu en laisse\s*Reste de la plage/)
  await expect(page.getByText(/Accès 66 : à repérer sur la carte/)).toBeVisible()
  await expect(page.getByRole('link', { name: 'Plan de la ville' })).toBeVisible()

  // Une plage passe le filtre par une seule de ses portions.
  await legende(page)
  await page.getByRole('button', { name: 'Interdit', exact: true }).click()
  await expect(page.getByText(/^1 plages? sur/)).toBeVisible()
})

test('changer l’heure puis le jour change le statut', async ({ page, isMobile }) => {
  await ouvrir(page, 'marinella anglet')
  await moment(page, isMobile)
  await page.getByRole('combobox', { name: 'Heure' }).selectOption('20 h')
  await expect(page.getByRole('status')).toHaveText(/Tenu en laisse/)
  await page.getByLabel('Date', { exact: true }).fill('2027-01-11')
  await expect(page.getByRole('status')).toHaveText(/Pas d’interdiction connue/)
})

test('le moment, la plage et le fond survivent au rechargement', async ({ page, isMobile }) => {
  await ouvrir(page, 'marinella anglet')
  await moment(page, isMobile)
  await page.getByLabel('Date', { exact: true }).fill('2027-08-03')
  await page.getByRole('button', { name: 'Jour suivant' }).click()
  await page.getByRole('combobox', { name: 'Heure' }).selectOption('8 h 30')
  await page.getByRole('button', { name: 'Afficher la photo aérienne' }).click()
  await page.reload()
  await expect(page.getByText(/^mer(credi|\.) 4 août, 8 h 30$/)).toBeVisible()
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(/marinella/i)
  await expect(page.getByRole('button', { name: 'Afficher le plan' })).toBeVisible()
  await moment(page, isMobile)

  await page.getByRole('button', { name: 'Maintenant' }).click()
  await page.reload()
  await expect(page.getByText(/^mer(credi|\.) 15 juil(let|\.), 14 h$/)).toBeVisible()
})

test('une commune sans fiche reste non vérifiée', async ({ page }) => {
  await ouvrir(page, 'grande plage biarritz')
  await expect(page.getByRole('status')).toHaveText('Non vérifié')
  await expect(page.getByText('n’a pas encore été vérifiée')).toBeVisible()
})

test('toucher une plage sur la carte ouvre sa fiche', async ({ page }) => {
  // Plage connue par un point : son cercle est exactement au centre du cadrage.
  await ouvrir(page, 'ilbarritz bidart')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(/ilbarritz/i)
  await page.waitForTimeout(600) // fin de l'animation de cadrage
  await page.getByRole('button', { name: 'Fermer la fiche' }).click()
  await page.waitForTimeout(600) // le panneau change de hauteur, puis la carte
  // Le cadrage laisse la plage au centre de l'espace libre entre les panneaux.
  const b = (await page.getByRole('application').boundingBox())!
  const centre = b.width > 800 ? [(420 + b.width - 60) / 2, (40 + b.height - 80) / 2] : [b.width / 2, (120 + b.height * 0.54 - 30) / 2] // prettier-ignore
  await page.getByRole('application').click({ position: { x: centre[0]!, y: centre[1]! } })
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(/ilbarritz/i)
})

test('un département se choisit, se classe, puis la liste suit la carte zoomée', async ({
  page,
}) => {
  await page.getByRole('combobox', { name: 'Département' }).selectOption('64')
  await expect(page.getByRole('heading', { name: 'Les plus ouvertes aux chiens' })).toBeVisible()
  const anglet = page.getByRole('button', { name: /Anglet/ })
  await expect(anglet).toContainText(/ouvert [78]\d %/)
  await page.getByRole('button', { name: 'Du 15 juin au 15 sept.' }).click()
  await expect(anglet).toContainText(/ouvert \d %|ouvert [12]\d %/)
  await anglet.click()
  await expect(page.getByRole('heading', { name: 'Plages à l’écran' })).toBeVisible()
  await page
    .getByRole('button', { name: /Marinella/ })
    .first()
    .click()
  await expect(page.getByRole('status')).toHaveText(/Interdit/)
  await page.getByRole('button', { name: 'Fermer la fiche' }).click()
  await page.getByRole('button', { name: 'Classement du département' }).click()
  await expect(page.getByRole('heading', { name: 'Les plus ouvertes aux chiens' })).toBeVisible()
})

test('la légende filtre la carte et la liste, et le filtre se garde', async ({ page }) => {
  await ouvrir(page, 'anglet')
  const interdit = page.getByRole('button', { name: 'Interdit', exact: true })
  const liste = page.getByRole('complementary')
  await expect(liste.getByRole('button', { name: /Marinella/ })).toBeVisible()

  await legende(page)
  await page.getByRole('button', { name: 'Tenu en laisse', exact: true }).click()
  await expect(liste).toContainText('Aucune plage ici ne passe le filtre.')
  await interdit.click()
  await page.getByRole('button', { name: 'Sable', exact: true }).click()
  await expect(liste.getByRole('button', { name: /Marinella/ })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('button', { name: /^Légende/ })).toContainText('3 filtres actifs')
  await legende(page)
  await expect(interdit).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('button', { name: 'Tout afficher' }).click()
  await expect(interdit).toHaveAttribute('aria-pressed', 'false')
})

test('la liste est dépliée au départ, se replie, et une plage choisie rouvre le panneau', async ({
  page,
}) => {
  await ouvrir(page, 'anglet')
  const marinella = page.getByRole('complementary').getByRole('button', { name: /Marinella/ })
  await expect(marinella).toBeVisible()
  await page.getByRole('button', { name: 'Replier la liste' }).click()
  await expect(marinella).toBeHidden()
  await ouvrir(page, 'marinella anglet')
  await expect(page.getByRole('status')).toBeVisible()
})

test('sur téléphone, le panneau se glisse et la carte garde sa place', async ({
  page,
  isMobile,
}) => {
  test.skip(!isMobile, 'panneau glissant propre au téléphone')
  await ouvrir(page, 'marinella anglet')
  const panneau = page.getByRole('complementary')
  const haut = async () => (await panneau.boundingBox())!.y
  const glisser = async (dy: number) => {
    await page.waitForTimeout(400) // fin du mouvement précédent
    const y = (await haut()) + 12
    await page.mouse.move(200, y)
    await page.mouse.down()
    await page.mouse.move(200, y + dy, { steps: 5 })
    await page.mouse.up()
  }
  const ecran = page.viewportSize()!.height
  await glisser(-250)
  await expect.poll(haut).toBeLessThan(ecran * 0.2)
  await glisser(900)
  await expect.poll(haut).toBeGreaterThan(ecran * 0.85)
  await expect(page.getByRole('heading', { name: /marinella/i })).toBeInViewport()
  await page.getByRole('button', { name: 'Déplier le panneau' }).click()
  await expect.poll(haut).toBeLessThan(ecran * 0.6)
  // Légende et date ne s'ouvrent pas l'une sur l'autre.
  await legende(page)
  await moment(page, isMobile)
  await expect(page.getByRole('list', { name: 'Filtrer par sol' })).toHaveCount(0)
})

test('« Voir toute la France » ramène au point de départ', async ({ page, zooms }) => {
  const depart = Math.max(...zooms)
  await ouvrir(page, 'marinella anglet')
  await expect.poll(() => Math.max(...zooms)).toBeGreaterThan(depart + 3)
  await page.waitForTimeout(600) // fin de l'animation de cadrage
  await page.getByRole('button', { name: 'Voir toute la France' }).click()
  await expect(page.getByRole('heading', { name: 'Où allez-vous ?' })).toBeVisible()
  await expect(page).not.toHaveURL(/#/)
})

test('les boutons de la carte ne bougent pas quand la liste se replie', async ({
  page,
  isMobile,
}) => {
  test.skip(isMobile, 'sur téléphone, ils suivent le panneau du bas')
  const bouton = page.getByRole('button', { name: 'Afficher la photo aérienne' })
  const avant = await bouton.boundingBox()
  await page.getByRole('button', { name: 'Replier la liste' }).click()
  expect(await bouton.boundingBox()).toEqual(avant)
  expect(avant!.x).toBeGreaterThan(page.viewportSize()!.width - 150)
})

test('le fond photo se choisit, le tableur se télécharge', async ({ page }) => {
  const photo = page.waitForRequest(/ORTHOPHOTOS/)
  await page.getByRole('button', { name: 'Afficher la photo aérienne' }).click()
  await photo
  const lien = page.getByRole('link', { name: /Toutes les règles et leurs sources/ })
  const csv = await page.request.get((await lien.getAttribute('href'))!)
  expect(await csv.text()).toContain('Département;INSEE;Commune')
})

test('rien ne déborde en largeur', async ({ page }) => {
  await ouvrir(page, 'marinella anglet')
  const [contenu, ecran] = await page.evaluate(() => [
    document.documentElement.scrollWidth,
    window.innerWidth,
  ])
  expect(contenu).toBeLessThanOrEqual(ecran!)
})

test('une panne de données est annoncée', async ({ page }) => {
  await page.route('**/data/regles.json', (r) => r.fulfill({ status: 500 }))
  await page.reload()
  await expect(page.getByRole('alert')).toContainText('n’ont pas pu être chargées')
})

test('« Autour de moi » cadre les plages proches, un refus est expliqué', async ({
  page,
  context,
}) => {
  const bouton = page.getByRole('button', { name: 'Autour de moi' })
  await bouton.click()
  await expect(page.getByRole('alert')).toContainText('Position indisponible')
  await context.grantPermissions(['geolocation'])
  await context.setGeolocation({ latitude: 43.506, longitude: -1.538 })
  await bouton.click()
  await expect(page.getByRole('heading', { name: 'Plages à l’écran' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Marinella/ }).first()).toBeVisible()
  await expect(page.getByRole('alert')).toHaveCount(0)
})

test('l’adresse de la page mène à la plage ouverte', async ({ page, browser, baseURL }) => {
  await ouvrir(page, 'marinella anglet')
  await expect(page).toHaveURL(/#.+/)
  const ami = await (await browser.newContext({ baseURL })).newPage()
  await ami.goto(page.url())
  await expect(ami.getByRole('heading', { level: 2 })).toHaveText(/marinella/i)
  await page.getByRole('button', { name: 'Fermer la fiche' }).click()
  await expect(page).not.toHaveURL(/#/)
})

test('le classement regroupe les plages par ville, mène à la fiche, puis on y revient', async ({
  page,
  zooms,
}) => {
  const depart = Math.max(...zooms)
  await page.getByRole('button', { name: /^Top 1 des villes/ }).click()
  const panneau = page.getByRole('complementary')
  const ville = panneau.getByRole('button', { name: /1\. Anglet/ })
  await expect(ville).toContainText('Boulangerie à 140 m, glacier à 90 m')
  await expect(panneau.getByRole('list', { name: /^Plages :/ })).toHaveCount(0)
  await ville.click()
  await expect.poll(() => Math.max(...zooms)).toBeGreaterThan(depart + 3)
  const plage = panneau.getByRole('list', { name: /^Plages :/ }).getByRole('button')
  await expect(plage).toContainText('Avant 10 h et après 19 h')
  await plage.click()
  await expect(page.getByRole('status')).toHaveText(/Interdit/)
  await expect(page.getByRole('link', { name: 'Au Bon Pain' })).toHaveAttribute('href', 'https://www.openstreetmap.org/node/1') // prettier-ignore
  await page.getByRole('button', { name: 'Fermer la fiche' }).click()
  await expect(plage).toBeVisible()
  await page.getByRole('button', { name: 'Retour aux plages' }).click()
  await expect(page.getByRole('heading', { name: 'Plages à l’écran' })).toBeVisible()
})
