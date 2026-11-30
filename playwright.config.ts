import { defineConfig, devices } from '@playwright/test'

const e2ePort = Number(process.env.E2E_PORT ?? 3100)
// CI serves the production build over local TLS: `next dev` broadcasts Fast Refresh on
// every Turbopack rebuild, which can swallow an in-flight click. Local runs stay on dev.
const e2eProductionServer = process.env.E2E_PRODUCTION_SERVER === 'true'
const e2eBaseURL = process.env.E2E_BASE_URL ?? `${e2eProductionServer ? 'https' : 'http'}://127.0.0.1:${e2ePort}`

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  expect: {
    timeout: 15_000
  },
  use: {
    baseURL: e2eBaseURL,
    ignoreHTTPSErrors: e2eProductionServer || process.env.E2E_IGNORE_HTTPS_ERRORS === 'true',
    // CI keeps the trace of the first failure; locally only retried tests record one.
    trace: process.env.CI ? 'retain-on-failure' : 'on-first-retry'
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
    { name: 'mobile-webkit', use: { ...devices['iPhone 13'] } }
  ],
  webServer: process.env.E2E_BASE_URL ? undefined : {
    command: e2eProductionServer
      ? 'node scripts/start-e2e-production.mjs'
      : `npx next dev --hostname 127.0.0.1 --port ${e2ePort}`,
    port: e2ePort,
    reuseExistingServer: !process.env.CI
  }
})
