import { defineConfig, devices } from '@playwright/test'

const e2ePort = Number(process.env.E2E_PORT ?? 3100)
const e2eBaseURL = process.env.E2E_BASE_URL ?? `http://127.0.0.1:${e2ePort}`

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  // CI runs against `next dev`: a Turbopack rebuild broadcasts a Fast Refresh to the open
  // page and can swallow an in-flight click. One retry absorbs that; flaky tests stay reported.
  retries: process.env.CI ? 1 : 0,
  expect: {
    timeout: 15_000
  },
  use: {
    baseURL: e2eBaseURL,
    ignoreHTTPSErrors: process.env.E2E_IGNORE_HTTPS_ERRORS === 'true',
    // CI keeps the trace of the first failure; locally only retried tests record one.
    trace: process.env.CI ? 'retain-on-failure' : 'on-first-retry'
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile-chromium', use: { ...devices['Pixel 7'] } },
    { name: 'mobile-webkit', use: { ...devices['iPhone 13'] } }
  ],
  webServer: process.env.E2E_BASE_URL ? undefined : {
    command: `npx next dev --hostname 127.0.0.1 --port ${e2ePort}`,
    port: e2ePort,
    reuseExistingServer: !process.env.CI
  }
})
