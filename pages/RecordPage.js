const { expect } = require('@playwright/test');
const { exact } = require('../utils/fieldy');
const { LoginPage } = require('./LoginPage');

function RecordPage(page, module, env) {
  const login = LoginPage(page);
  function form() {
    return module.formRole
      ? page.getByRole(module.formRole, module.formName ? exact(module.formName) : {})
      : page;
  }
  async function fill(fields) {
    for (const [label, value] of Object.entries(fields)) {
      await form().getByLabel(label, { exact: true }).fill(value);
    }
  }
  async function findRow(name) {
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

  async function create(original, values) {
    if (module.parent) await page.getByRole(module.parentRole, exact(module.parent)).click();
    await page.getByRole(module.navRole, exact(module.nav)).click();
    await page.getByRole('button', exact(module.create)).click();
    await fill({ ...values, [module.nameField]: original });
    await login.verifyTenant(env);
    await form().getByRole('button', exact(module.save)).click();
    if (module.backAfterCreate) await page.getByRole('link', exact(module.backAfterCreate)).click();
    await findRow(original);
  }

  async function edit(original, updated) {
    const { row, cell } = await findRow(original);
    if (module.editFromDetail) {
      await cell.click();
      await page.getByRole('button', exact(module.edit)).click();
    } else {
      if (module.actions) await row.getByRole('button', exact(module.actions)).click();
      const scope = module.actions ? page : row;
      await scope.getByRole(module.editRole, exact(module.edit)).click();
    }
    await fill({ [module.nameField]: updated });
    await login.verifyTenant(env);
    await form().getByRole('button', exact(module.update)).click();
    if (module.backAfterEdit) await page.getByRole('link', exact(module.backAfterEdit)).click();
  }

  return { create, edit, findRow };
}

module.exports = { RecordPage };
