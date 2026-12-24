const { expect } = require('@playwright/test');
const { exact, origin, onQA, formFor } = require('../utils/fieldy');
const ui = require('./fieldy-ui');

function LoginPage(page) {
  async function signIn(url, env) {
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForURL((u) => u.origin === origin && u.pathname === '/login');
    // Let the login form process keyboard and blur events before submission.
    for (const [selector, value] of [
      ['input#email, input[placeholder="Enter email or username"]', env.FIELDY_EMAIL.trim()],
      ['input#password, input[placeholder="Enter your password"]', env.FIELDY_PASSWORD],
    ]) {
      const input = page.locator(selector);
      await input.click();
      await input.clear();
      await input.pressSequentially(value, { delay: 120 });
      await input.press('Tab');
    }
    await page.getByRole('button', exact('Sign in')).click();
    const dashboard = page.getByRole('heading', exact('Dashboard')).first();
    const rejected = page.getByText('Not authenticated', { exact: true });
    await dashboard.or(rejected).first().waitFor({ state: 'visible', timeout: 90000 });
    if (await rejected.isVisible()) throw new Error('Fieldy rejected sign-in');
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
