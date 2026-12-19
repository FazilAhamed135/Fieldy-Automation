const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseEnv } = require('node:util');

// Keep Playwright diagnostics from printing navigation and form values.
delete process.env.DEBUG;
delete process.env.PWDEBUG;
const { chromium } = require('@playwright/test');
const { login, profile } = require('./fieldy-ui');
const exact = name => ({ name, exact: true });

let step = 'reading the project .env file';
async function checkLogin() {
  const env = parseEnv(readFileSync(join(__dirname, '.env'), 'utf8'));
  step = 'checking FIELDY_ENABLE_WRITES=no';
  if (env.FIELDY_ENABLE_WRITES !== 'no') throw new Error();
  step = 'checking the HTTPS URL and required credentials';
  const url = new URL(env.FIELDY_URL);
  const email = env.FIELDY_EMAIL?.trim();
  if (url.protocol !== 'https:' || !email || !env.FIELDY_PASSWORD) throw new Error();

  step = 'starting Chromium';
  const browser = await chromium.launch();
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(12_000);
    step = 'opening the login page';
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    step = 'entering the email';
    await page.getByRole('textbox', exact(login.email)).fill(email);
    if (login.next) await page.getByRole('button', exact(login.next)).click();
    step = 'submitting the login form';
    await page.getByLabel(login.password, { exact: true }).fill(env.FIELDY_PASSWORD);
    await page.getByRole('button', exact(login.submit)).click();

    step = 'verifying the Dashboard heading';
    await page.getByRole(login.dashboardRole, exact(login.dashboard)).first().waitFor();
    step = 'opening the profile';
    await page.getByRole(profile.role, { name: profile.name }).click();
    step = 'matching the visible profile email to FIELDY_EMAIL';
    await page.locator(profile.panel).getByText(email, { exact: true }).waitFor({ state: 'visible' });
  } finally {
    await browser.close();
  }
}

checkLogin().then(() => {
  console.log('Dashboard opened and profile email matched.');
}).catch(() => {
  // Playwright errors can contain the URL, typed values and page text.
  console.error('Login check failed while ' + step + '.');
  process.exitCode = 1;
});
