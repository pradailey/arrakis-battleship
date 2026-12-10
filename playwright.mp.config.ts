import { defineConfig, devices } from '@playwright/test'

const MP_PORT = 8787
const UI_PORT = 4174
const MP_URL = `http://127.0.0.1:${MP_PORT}`
const UI_URL = `http://localhost:${UI_PORT}`

export default defineConfig({
  testDir: './e2e-mp',
  fullyParallel: false,
  workers: 1,
  timeout: 120_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: UI_URL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], channel: 'chromium' } }],
  webServer: [
    {
      command: [
        'npx --prefix server wrangler dev',
        '--config server/wrangler.jsonc',
        `--port ${MP_PORT}`,
        '--ip 127.0.0.1',
        `--var ALLOWED_ORIGINS:${UI_URL},http://127.0.0.1:${UI_PORT}`,
        '--var RECONNECT_GRACE_MS:4000',
        '--var RATE_LIMIT_MESSAGES:400',
      ].join(' '),
      url: `${MP_URL}/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
    {
      command: `VITE_MP_URL=${MP_URL} npx vite build --outDir dist-mp && npx vite preview --outDir dist-mp --port ${UI_PORT} --strictPort --host localhost`,
      url: UI_URL,
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
})
