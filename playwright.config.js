const { defineConfig } = require('@playwright/test');
module.exports = defineConfig({ testMatch: '**/fieldy.spec.js', workers: 1, retries: 0, timeout: 60_000, expect: { timeout: 12_000 }, use: { browserName: 'chromium', trace: 'off', video: 'off', screenshot: 'off' } });
