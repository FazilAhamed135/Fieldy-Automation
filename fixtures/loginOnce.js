const { chromium } = require('@playwright/test');
const path = require('node:path');
const { env, origin } = require('../utils/environment');
const { LoginPage } = require('../pages/LoginPage');

module.exports = async function loginOnce(config) {
  const missing = ['FIELDY_EMAIL', 'FIELDY_PASSWORD'].filter(key => !env[key]?.trim());
  if (missing.length) {
    const production = process.env.FIELDY_ENV === 'production';
    const file = production ? '.env' : '.env.qa';
    const hint = production ? '' : ' For the production account, use npm run test:production -- --read-only to check login.';
    throw new Error('Missing ' + missing.join(' and ') + ' in ' + file + '.' + hint);
  }
  const { channel, headless } = config.projects[0].use;
  const browser = await chromium.launch({ channel, headless });
  let page;
  delete process.env.FIELDY_LOGIN_SCREENSHOT;
  try {
    page = await browser.newPage();
    await LoginPage(page).signIn(new URL(env.FIELDY_URL), env);
    await page.waitForURL(url => url.origin === origin && url.pathname !== '/login');
    // Pass the authenticated state to this run's workers without writing credentials to disk.
    process.env.FIELDY_RUN_STATE = JSON.stringify(await page.context().storageState());
    console.log('Signed in once for this Fieldy run.');
  } catch (error) {
    if (page && !page.isClosed()) {
      const file = path.join(config.projects[0].outputDir, 'login-failure.png');
      try {
        await page.screenshot({ path: file, mask: [page.locator('input')], timeout: 5000 });
        process.env.FIELDY_LOGIN_SCREENSHOT = file;
      } catch {
        console.warn('Login screenshot unavailable');
      }
    }
    throw new Error('Fieldy sign-in failed (' + error.name + '). Check the login page and account settings.');
  } finally {
    await browser.close();
  }
  return () => { delete process.env.FIELDY_RUN_STATE; };
};
