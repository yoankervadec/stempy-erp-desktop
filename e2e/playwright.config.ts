import { defineConfig } from '@playwright/test'

/**
 * End-to-end tests: the built app (out/, `npm run test:e2e` builds it first)
 * driven through Playwright's Electron support, against the server the build
 * points at (MAIN_VITE_SERVER_URL in .env). See docs/TESTING.md.
 */
export default defineConfig({
  testDir: '.',
  // Half a setup (a user without a password, a misspelt variable) fails the run.
  globalSetup: './globalSetup.ts',
  // One app at a time: they share the server, its session and its data.
  workers: 1,
  fullyParallel: false,
  timeout: 60_000,
  expect: { timeout: 8_000 },
  reporter: [['list']],
  use: { actionTimeout: 8_000 }
})
