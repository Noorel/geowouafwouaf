import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  // Quatre pages à la fois : au-delà, le chargement des 8 Mo de plages fausse les délais.
  workers: 4,
  expect: { timeout: 10_000 },
  forbidOnly: !!process.env.CI,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4187',
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'bureau',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
    { name: 'mobile', use: { ...devices['Pixel 7'] } },
  ],
  // Les tests portent sur le site construit, celui qui part en ligne.
  webServer: {
    command: 'npm run build-only && npx vite preview --port 4187 --strictPort',
    url: 'http://localhost:4187',
    reuseExistingServer: false,
  },
})
