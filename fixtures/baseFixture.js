const { env, writes } = require('../utils/environment');
const { test: base } = require('@playwright/test');
const { LoginPage } = require('../pages/LoginPage');

const test = base.extend({
  signedInPage: async ({ page }, use) => {
    base.skip(!writes, 'Disabled until writes are enabled.');
    for (const key of ['FIELDY_URL', 'FIELDY_EMAIL', 'FIELDY_PASSWORD', 'FIELDY_QA_TENANT']) {
      if (!env[key]) throw new Error('Missing ' + key + '. See README.md.');
    }
    await LoginPage(page).signInToTenant(env);
    await use(page);
  },
});

module.exports = { test };
