const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseEnv } = require('node:util');

delete process.env.DEBUG;
delete process.env.PWDEBUG;
const { chromium } = require('@playwright/test');

const { expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
const ui = require('./fieldy-ui');
const contact = ui.modules.find(item => item.label === 'Contact');
const exact = name => ({ name, exact: true });
const write = process.argv.length === 3 && process.argv[2] === '--create-edit';
const origin = 'https://automationcodex.getfieldy.com';

function checkOrigin(page) {
  if (new URL(page.url()).origin !== origin) throw new Error();
}

async function checkWorkspace(page, tenant, required) {
  checkOrigin(page);
  const indicator = page.locator(
    '[data-testid="current-workspace"]:visible, [aria-label="Workspace"]:visible, [aria-label="Current workspace"]:visible'
  ).or(page.getByText(/^(?:current )?(?:workspace|tenant)\s*:\s*.+$/i).filter({ visible: true }));
  if (await indicator.count()) {
    const shown = (await indicator.innerText()).replace(/^(?:current )?(?:workspace|tenant)\s*:\s*/i, '').trim();
    if (!tenant || shown !== tenant) throw new Error();
    return true;
  }
  if (tenant) {
    const button = page.getByRole(ui.tenant.role, exact(tenant));
    if (required) await button.waitFor();
    return await button.isVisible();
  }
  if (required) throw new Error();
  return false;
}

async function verifyAccount(page, env) {
  checkOrigin(page);
  stage = 'opening the profile menu';
  await page.getByRole(ui.profile.role, { name: ui.profile.name }).click();
  const panel = page.locator(ui.profile.panel).filter({ visible: true });
  stage = 'checking the profile email';
  await panel.getByText(env.FIELDY_EMAIL.trim(), { exact: true }).waitFor();
  stage = 'checking the workspace against FIELDY_QA_TENANT';
  const tenant = env.FIELDY_QA_TENANT?.trim();
  const matched = await checkWorkspace(page, tenant, false);
  await page.keyboard.press('Escape');
  await panel.waitFor({ state: 'hidden' });
  const headerMatched = await checkWorkspace(page, tenant, write);
  console.log(matched || headerMatched ? 'Workspace matched.' : 'Workspace not identified. Only the profile email was verified.');
}

async function findContact(page, name) {
  const search = page.getByRole(contact.searchRole, exact(contact.search));
  await search.fill(name);
  if (contact.searchOnEnter) await search.press('Enter');
  const cell = page.getByRole(contact.cellRole, exact(name));
  const row = page.getByRole(contact.rowRole).filter({ has: cell });
  await expect(row).toHaveCount(1, { timeout: 12000 });
  await row.waitFor();
  return row;
}

async function createAndEdit(page, env) {
  const tenant = env.FIELDY_QA_TENANT.trim();
  const id = randomUUID();
  const name = 'QA Contact ' + id;
  const updated = name + ' Updated';
  const email = 'qa-' + id + '@example.test';
  const nameField = page.getByLabel(contact.nameField, { exact: true });
  const emailField = page.getByLabel(contact.emailField, { exact: true });
  stage = 'creating one QA contact';
  await checkWorkspace(page, tenant, true);
  await page.getByRole('button', exact(contact.create)).click();
  await nameField.fill(name);
  await emailField.fill(email);
  await checkWorkspace(page, tenant, true);
  await page.getByRole('button', exact(contact.save)).click();

  stage = 'finding the newly created contact in Contacts';
  const row = await findContact(page, name);
  await checkWorkspace(page, tenant, true);
  await row.getByRole(contact.editRole, exact(contact.edit)).click();
  stage = 'confirming the original name and generated email before editing';
  await expect(nameField).toHaveValue(name);
  await expect(emailField).toHaveValue(email);
  await nameField.fill(updated);
  await checkWorkspace(page, tenant, true);
  await expect(emailField).toHaveValue(email);
  await page.getByRole('button', exact(contact.update)).click();
  stage = 'verifying the updated contact in Contacts';
  await findContact(page, updated);
}

let stage = 'loading local configuration';
async function smoke() {
  const env = parseEnv(readFileSync(join(__dirname, '.env'), 'utf8'));

  const url = new URL(env.FIELDY_URL || '/en', origin);
  if (url.origin !== origin || !env.FIELDY_EMAIL?.trim() || !env.FIELDY_PASSWORD ||
      (env.FIELDY_ENABLE_WRITES ?? 'no') !== (write ? 'yes' : 'no') || (write && !env.FIELDY_QA_TENANT?.trim())) throw new Error();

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

    stage = 'opening Contacts';
    checkOrigin(page);
    await page.getByRole('link', exact('Contact')).and(page.locator('[data-sidebar=menu-button]')).click();
    stage = 'verifying the Contacts list';
    await page.getByRole('heading', { ...exact('Contacts'), level: 1 }).waitFor();
    await page.locator('table:visible, [role=grid]:visible, [role=table]:visible').waitFor();
    await verifyAccount(page, env);
    if (write) await createAndEdit(page, env);
  } finally {
    await browser.close();
  }
}

smoke().then(() => console.log(write ? 'PASS - Contact created and renamed.' : 'PASS - Contacts opened and profile email matched.')).catch(() => {
  // Raw browser errors may contain form values.
  console.error('FAIL - ' + stage);
  process.exitCode = 1;
});