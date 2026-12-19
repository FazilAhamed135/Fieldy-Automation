const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseEnv } = require('node:util');

delete process.env.DEBUG;
delete process.env.PWDEBUG;
const { chromium } = require('@playwright/test');

let stage = 'loading local configuration';
async function smoke() {
  const env = parseEnv(readFileSync(join(__dirname, '.env'), 'utf8'));
  const origin = 'https://automationcodex.getfieldy.com';
  const url = new URL(env.FIELDY_URL || '/en', origin);
  if (url.origin !== origin || !env.FIELDY_EMAIL?.trim() || !env.FIELDY_PASSWORD ||
      (env.FIELDY_ENABLE_WRITES ?? 'no') !== 'no') throw new Error();

  stage = 'launching Chromium';
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    stage = 'waiting for the login redirect';
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForURL(u => u.origin === origin && u.pathname === '/login',
      { waitUntil: 'domcontentloaded' });

    stage = 'entering the email';
    await page.locator('input#email').fill(env.FIELDY_EMAIL.trim());
    stage = 'entering the password';
    await page.locator('input#password').fill(env.FIELDY_PASSWORD);
    stage = 'clicking Sign in';
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    stage = 'waiting for the Dashboard heading';
    await page.waitForURL(u => u.origin === origin && u.pathname !== '/login',
      { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Dashboard', exact: true })
      .first().waitFor({ state: 'visible' });
  } finally {
    await browser.close();
  }
}

smoke().then(() => console.log('PASS - Dashboard opened.')).catch(() => {
  // Raw browser errors may contain form values.
  console.error('FAIL - ' + stage);
  process.exitCode = 1;
});