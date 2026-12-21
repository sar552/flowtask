import { defineConfig, devices } from '@playwright/test'

// Browser tests for FlowTask against a running development site. See DEVELOPMENT.md ("Browser tests").
//   FLOWTASK_E2E_SITE=<site> yarn e2e
// The global setup creates disposable users (frontend/e2e/.state, git-ignored) and the teardown
// removes them with everything they created. Tests run one at a time: they share those users.
export default defineConfig({
  testDir: './e2e',
  globalSetup: './e2e/global-setup.ts',
  globalTeardown: './e2e/global-teardown.ts',
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  outputDir: './e2e/.results',
  reporter: [['list'], ['html', { open: 'never', outputFolder: './e2e/.report' }]],
  use: {
    baseURL: process.env.FLOWTASK_E2E_BASE_URL || 'http://localhost:8000',
    // the Chrome already installed on the machine; set FLOWTASK_E2E_CHANNEL= (empty) to use
    // Playwright's own Chromium after `npx playwright install chromium`
    channel: process.env.FLOWTASK_E2E_CHANNEL ?? 'chrome',
    locale: 'en-US',
    actionTimeout: 15_000,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // a fake microphone that is allowed without a prompt, for the voice message tests
    launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
    permissions: ['microphone'],
  },
  projects: [
    { name: 'desktop', testIgnore: /mobile\.spec\.ts/, use: { viewport: { width: 1440, height: 900 } } },
    { name: 'mobile', testMatch: /mobile\.spec\.ts/, use: { ...devices['Pixel 7'], channel: process.env.FLOWTASK_E2E_CHANNEL ?? 'chrome' } },
  ],
})
