const { test, expect } = require('@playwright/test');
const { randomUUID } = require('node:crypto');
const ui = require('./fieldy-ui');

const env = process.env;
const liveEnabled = env.FIELDY_ENABLE_WRITES === 'yes';
const exact = (name) => ({ name, exact: true });
test.describe.configure({ retries: 0 });

test.beforeEach(async ({ page }) => {
  test.skip(!liveEnabled, 'Disabled by default. Explicitly enable writes only in an approved QA tenant.');
  for (const key of ['FIELDY_URL', 'FIELDY_EMAIL', 'FIELDY_PASSWORD', 'FIELDY_QA_TENANT']) {
    if (!env[key]) throw new Error('Missing ' + key + '. See README.md.');
  }
  const url = new URL(env.FIELDY_URL);
  if (url.protocol !== 'https:') throw new Error('Fieldy URL must use HTTPS');
  await page.goto(url.href);
  await page.getByRole('textbox', exact(ui.login.email)).fill(env.FIELDY_EMAIL);
  if (ui.login.next) await page.getByRole('button', exact(ui.login.next)).click();
  await page.getByLabel(ui.login.password, { exact: true }).fill(env.FIELDY_PASSWORD);
  await page.getByRole('button', exact(ui.login.submit)).click();
  await expect(page.getByRole(ui.login.dashboardRole, exact(ui.login.dashboard)).first()).toBeVisible();
  await verifyTenant(page);
});

async function verifyTenant(page) {
  expect(new URL(page.url()).origin, 'Unexpected site after login/navigation').toBe(new URL(env.FIELDY_URL).origin);
  await expect(page.getByRole(ui.tenant.role, exact(env.FIELDY_QA_TENANT)), 'Exact QA tenant indicator must be visible before this test may write').toBeVisible();
}

function form(page, module) {
  return module.formRole ? page.getByRole(module.formRole, module.formName ? exact(module.formName) : {}) : page;
}
async function fill(page, module, fields) {
  for (const [label, value] of Object.entries(fields)) {
    await form(page, module).getByLabel(label, { exact: true }).fill(value);
  }
}
async function findRow(page, module, name) {
  if (module.search) {
    const search = page.getByRole(module.searchRole, exact(module.search));
    await search.fill(name);
    if (module.searchOnEnter) await search.press('Enter');
  }
  const cell = page.getByRole(module.cellRole, exact(name));
  const row = page.getByRole(module.rowRole).filter({ has: cell });
  await expect(row).toHaveCount(1);
  await expect(row).toBeVisible();
  return { row, cell: row.getByRole(module.cellRole, exact(name)) };
}

for (const module of ui.modules) {
  test(module.label + ': create, edit, verify in list', async ({ page }) => {
    const id = randomUUID().slice(0, 8);
    const original = 'QA ' + module.label + ' ' + id;
    const updated = original + ' Updated';
    const values = { ...module.extraFields };
    if (module.emailField) values[module.emailField] = 'qa-' + id + '@example.test';

    await test.step('Create a unique QA record', async () => {
      if (module.parent) await page.getByRole(module.parentRole, exact(module.parent)).click();
      await page.getByRole(module.navRole, exact(module.nav)).click();
      await page.getByRole('button', exact(module.create)).click();
      await fill(page, module, { ...values, [module.nameField]: original });
      await verifyTenant(page);
      await form(page, module).getByRole('button', exact(module.save)).click();
      if (module.backAfterCreate) await page.getByRole('link', exact(module.backAfterCreate)).click();
      await findRow(page, module, original);
    });
    await test.step('Edit only the newly created record', async () => {
      const { row, cell } = await findRow(page, module, original);
      if (module.editFromDetail) {
        await cell.click();
        await page.getByRole('button', exact(module.edit)).click();
      } else {
        if (module.actions) await row.getByRole('button', exact(module.actions)).click();
        const scope = module.actions ? page : row;
        await scope.getByRole(module.editRole, exact(module.edit)).click();
      }
      await fill(page, module, { [module.nameField]: updated });
      await verifyTenant(page);
      await form(page, module).getByRole('button', exact(module.update)).click();
      if (module.backAfterEdit) await page.getByRole('link', exact(module.backAfterEdit)).click();
    });
    await test.step('Verify the edited name in the list', async () => {
      await findRow(page, module, updated);
    });
  });
}
