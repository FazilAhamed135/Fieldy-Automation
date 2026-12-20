const { expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
const ui = require('./fieldy-ui');
const contact = ui.modules.find((item) => item.label === 'Contact');
const exact = (name) => ({ name, exact: true });
const { origin } = require('../utils/environment');

function ContactsSmokePage(page, progress, write) {
  function checkOrigin() {
    if (new URL(page.url()).origin !== origin) throw new Error();
  }

  async function checkWorkspace(tenant, required) {
    checkOrigin();
    const indicator = page
      .locator(
        '[data-testid="current-workspace"]:visible, [aria-label="Workspace"]:visible, [aria-label="Current workspace"]:visible',
      )
      .or(
        page.getByText(/^(?:current )?(?:workspace|tenant)\s*:\s*.+$/i).filter({ visible: true }),
      );
    if (await indicator.count()) {
      const shown = (await indicator.innerText())
        .replace(/^(?:current )?(?:workspace|tenant)\s*:\s*/i, '')
        .trim();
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

  async function verifyAccount(env) {
    checkOrigin();
    progress.stage = 'opening the profile menu';
    await page.getByRole(ui.profile.role, { name: ui.profile.name }).click();
    const panel = page.locator(ui.profile.panel).filter({ visible: true });
    progress.stage = 'checking the profile email';
    await panel.getByText(env.FIELDY_EMAIL.trim(), { exact: true }).waitFor();
    progress.stage = 'checking the workspace against FIELDY_QA_TENANT';
    const tenant = env.FIELDY_QA_TENANT?.trim();
    const matched = await checkWorkspace(tenant, false);
    await page.keyboard.press('Escape');
    await panel.waitFor({ state: 'hidden' });
    const headerMatched = await checkWorkspace(tenant, write);
    console.log(
      matched || headerMatched
        ? 'Workspace matched.'
        : 'Workspace not identified. Only the profile email was verified.',
    );
  }

  async function findContact(name) {
    const search = page.getByRole(contact.searchRole, exact(contact.search));
    await search.fill(name);
    if (contact.searchOnEnter) await search.press('Enter');
    const cell = page.getByRole(contact.cellRole, exact(name));
    const row = page.getByRole(contact.rowRole).filter({ has: cell });
    await expect(row).toHaveCount(1, { timeout: 12000 });
    await row.waitFor();
    return row;
  }

  async function createAndEdit(env) {
    const tenant = env.FIELDY_QA_TENANT.trim();
    const id = randomUUID();
    const name = 'QA Contact ' + id;
    const updated = name + ' Updated';
    const email = 'qa-' + id + '@example.test';
    const nameField = page.getByLabel(contact.nameField, { exact: true });
    const emailField = page.getByLabel(contact.emailField, { exact: true });
    progress.stage = 'creating one QA contact';
    await checkWorkspace(tenant, true);
    await page.getByRole('button', exact(contact.create)).click();
    await nameField.fill(name);
    await emailField.fill(email);
    await checkWorkspace(tenant, true);
    await page.getByRole('button', exact(contact.save)).click();

    progress.stage = 'finding the newly created contact in Contacts';
    const row = await findContact(name);
    await checkWorkspace(tenant, true);
    await row.getByRole(contact.editRole, exact(contact.edit)).click();
    progress.stage = 'confirming the original name and generated email before editing';
    await expect(nameField).toHaveValue(name);
    await expect(emailField).toHaveValue(email);
    await nameField.fill(updated);
    await checkWorkspace(tenant, true);
    await expect(emailField).toHaveValue(email);
    await page.getByRole('button', exact(contact.update)).click();
    progress.stage = 'verifying the updated contact in Contacts';
    await findContact(updated);
  }

  async function open(url, env) {
    progress.stage = 'waiting for the login redirect';
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForURL((u) => u.origin === origin && u.pathname === '/login', {
      waitUntil: 'domcontentloaded',
    });

    progress.stage = 'entering the email';
    await page
      .locator('input#email, input[placeholder="Enter email or username"]')
      .fill(env.FIELDY_EMAIL.trim());
    progress.stage = 'entering the password';
    await page
      .locator('input#password, input[placeholder="Enter your password"]')
      .fill(env.FIELDY_PASSWORD);
    progress.stage = 'clicking Sign in';
    await page.getByRole('button', { name: 'Sign in', exact: true }).click();

    progress.stage = 'waiting for the Dashboard heading';
    await page.waitForURL((u) => u.origin === origin && u.pathname !== '/login', {
      waitUntil: 'domcontentloaded',
    });
    await page
      .getByRole('heading', { name: 'Dashboard', exact: true })
      .first()
      .waitFor({ state: 'visible' });

    progress.stage = 'opening Contacts';
    checkOrigin();
    await page
      .getByRole('link', { name: /^(Contact|Individual)$/ })
      .and(page.locator('a[href$="/customer/contacts"], [data-sidebar=menu-button]'))
      .click();
    progress.stage = 'verifying the Contacts list';
    await page.getByRole('heading', { name: /^(Contacts?|Individuals?)$/i, level: 1 }).waitFor();
    await page.locator('table:visible, [role=grid]:visible, [role=table]:visible').waitFor();
    await verifyAccount(env);
  }
  return { open, createAndEdit };
}

module.exports = { ContactsSmokePage };
