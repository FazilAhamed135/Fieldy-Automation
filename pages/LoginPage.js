const { expect } = require('@playwright/test');
const { exact, origin, onQA, formFor } = require('../utils/fieldy');
const ui = require('./fieldy-ui');

function LoginPage(page) {
  async function signIn(url, env) {
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForURL((u) => u.origin === origin && u.pathname === '/login');
    await page
      .locator('input#email, input[placeholder="Enter email or username"]')
      .fill(env.FIELDY_EMAIL.trim());
    await page
      .locator('input#password, input[placeholder="Enter your password"]')
      .fill(env.FIELDY_PASSWORD);
    await page.getByRole('button', exact('Sign in')).click();
    await page.getByRole('heading', exact('Dashboard')).first().waitFor();
  }

  async function signInToTenant(env) {
    const url = new URL(env.FIELDY_URL);
    if (url.protocol !== 'https:') throw new Error('Fieldy URL must use HTTPS');
    await page.goto(url.href);
    onQA(page);
    await page.getByRole('textbox', exact(ui.login.email)).fill(env.FIELDY_EMAIL);
    if (ui.login.next) await page.getByRole('button', exact(ui.login.next)).click();
    onQA(page);
    await page.getByLabel(ui.login.password, { exact: true }).fill(env.FIELDY_PASSWORD);
    await page.getByRole('button', exact(ui.login.submit)).click();
    await expect(
      page.getByRole(ui.login.dashboardRole, exact(ui.login.dashboard)).first(),
    ).toBeVisible();
    await verifyTenant(env);
  }

  async function verifyTenant(env) {
    expect(new URL(page.url()).origin, 'Unexpected site after login/navigation').toBe(
      new URL(env.FIELDY_URL).origin,
    );
    await expect(
      page.getByRole(ui.tenant.role, exact(env.FIELDY_QA_TENANT)),
      'Exact QA tenant indicator must be visible before this test may write',
    ).toBeVisible();
  }

  return { signIn, signInToTenant, verifyTenant };
}

module.exports = { LoginPage };
