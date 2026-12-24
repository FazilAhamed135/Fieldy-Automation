const { defineConfig } = require('@playwright/test');
const { existsSync, readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseEnv } = require('node:util');

function credentials(file) {
  const path = join(__dirname, file);
  if (!existsSync(path)) return {};
  return parseEnv(readFileSync(path, 'utf8'));
}

// Resolve the target before discovery so setup, workers and reports agree.
// An explicit target or partially configured QA account must never switch servers.
if (process.env.FIELDY_ENV === undefined) {
  const qa = credentials('.env.qa');
  if (!qa.FIELDY_EMAIL?.trim() && !qa.FIELDY_PASSWORD?.trim()) {
    const production = credentials('.env');
    if (production.FIELDY_EMAIL?.trim() && production.FIELDY_PASSWORD?.trim()) {
      process.env.FIELDY_ENV = 'production';
      process.env.FIELDY_ALLOW_PRODUCTION_WRITES = 'no';
      process.env.FIELDY_SMOKE_MODE = 'read';
      console.log('QA credentials are empty. Running read-only checks on the configured production account.');
    }
  }
}

module.exports = defineConfig({
  testDir: './tests',
  globalSetup: require.resolve('./fixtures/loginOnce'),
  projects: [
    { name: 'Contact', testMatch: '**/Contact.spec.js' },
    { name: 'Company', testMatch: '**/company.spec.js' },
    { name: 'Global Asset', testMatch: '**/global asset.spec.js' },
    { name: 'Other', testMatch: '**/*.spec.js',
      testIgnore: ['**/Contact.spec.js', '**/company.spec.js', '**/global asset.spec.js'] },
  ],
  reporter: [
    ['list'],
    ['allure-playwright', { resultsDir: 'test-results/allure-results' }],
    ['./reporters/failureReport.js'],
  ],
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
