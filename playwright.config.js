const { defineConfig } = require('@playwright/test');

module.exports = defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  testIgnore: process.env.FIELDY_SMOKE_MODE ? [] : ['**/contacts-smoke.spec.js'],
  reporter: [['list'], ['allure-playwright', { resultsDir: 'test-results/allure-results' }]],
  workers: 1,
  retries: 0,
  timeout: 60_000,
  expect: { timeout: 12_000 },
  use: {
    browserName: 'chromium',
    channel: process.env.FIELDY_BROWSER === 'chrome' ? 'chrome' : undefined,
    trace: 'off',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
});
