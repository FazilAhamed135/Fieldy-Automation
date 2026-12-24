const { test } = require('../fixtures/baseFixture');
const { expect } = require('@playwright/test');
const { sharedPage } = require('../fixtures/sharedPage');
const { env, writes } = require('../utils/environment');
const { exact, formFor, onQA } = require('../utils/fieldy');
const { isSelected } = require('../utils/modules');
const { dataForRun } = require('../test-data/contactData');
const { ContactPage } = require('../pages/ContactPage');
const { LocationAssetPage } = require('../pages/LocationAssetPage');
const { addTag, uploadFile } = require('../pages/formControls');
const { JobPage } = require('../pages/JobPage');
const { TaskAmcPage } = require('../pages/TaskAmcPage');
const { ActivityPage } = require('../pages/ActivityPage');

function companyData() {
  const { initial, changed } = dataForRun();
  const person = dataForRun();
  for (const [record, contact, version] of [
    [initial, person.initial, 'East'],
    [changed, person.changed, 'West'],
  ]) {
    record.parentType = 'company';
    record.name = 'QA ' + version + ' ' + record.id;
    record.website = 'https://' + version.toLowerCase() + record.id + '.example.test';
    record.file = version[0] + record.id.slice(0, 7) + '.txt';
    record.contact = {
      name: contact.name,
      email: contact.email,
      phone: contact.phone,
      designation: version + ' Manager',
    };
  }
  return { initial, changed };
}

async function openCompanies(page) {
  onQA(page);
  await page.getByRole('link', { name: /^Compan(y|ies)$/i }).click();
  await page.locator('main').getByPlaceholder(/^Search compan(y|ies)/i).waitFor();
  onQA(page);
}

if (!writes || process.env.FIELDY_SMOKE_MODE === 'read') {
  test('Verify Companies workspace using the existing session', async ({ page }) => {
    await openCompanies(page);
    await expect(page.locator('main').getByText('Add company', { exact: true })).toBeVisible();
  });
}

test.describe('Company lifecycle', () => {
  test.describe.configure({ mode: 'serial', timeout: 300000 });
  test.skip(!writes || (process.env.FIELDY_SMOKE_MODE ?? 'all') !== 'all',
    'Company flows require writes and full workflow mode');

  const { initial, changed } = companyData();
  const balanceChecks = [];
  const balanceScreenshots = [];
  let page, main, related, customer, associate, listUrl, detail;
  sharedPage(async (browserPage) => {
    page = browserPage;
    page.setDefaultTimeout(30000);
    onQA(page);
    main = page.locator('main');
    const progress = {};
    related = LocationAssetPage(page, progress);
    customer = ContactPage(page, progress, related);
    associate = env.FIELDY_QA_ASSOCIATE?.trim() || await customer.qaAssociate(env.FIELDY_EMAIL.trim());
    await openCompanies(page);
    listUrl = page.url();
  });

  const search = () => main.getByPlaceholder(/^Search compan(y|ies)/i);
  const phone = (scope) => scope.locator('input[type=tel], input[placeholder*="contact number" i], input[placeholder*="phone number" i]');
  const digits = (number) => new RegExp(number.split('').join('[- ()\\s]*'));
  const fields = ['name', 'email', 'website', 'tax_number', 'opening_balance', 'credit', 'debit'];

  async function companyFields(data, verify = false) {
    const form = formFor(page);
    const inputs = fields.map(key => [form.locator('input#' + key), data[key]]);
    inputs.push([phone(form), data.phone]);
    for (const [input, value] of inputs) {
      if (!verify) await input.fill(value);
      await expect(input).toHaveValue(value);
    }
    if (verify) {
      await expect(form.getByText(data.tag, { exact: true })).toBeVisible();
      await expect(form.getByText(data.file, { exact: true })).toBeVisible();
      return;
    }
    if (data === changed) {
      const previous = form.getByText(initial.tag, { exact: true });
      await previous.locator('xpath=ancestor-or-self::*[.//button][1]').getByRole('button').click();
      await expect(form.getByPlaceholder('Type and press enter to add tags')).toBeVisible();
    }
    await addTag(form, data.tag);
    if (data === initial) {
      const picker = form.locator('#associate_users');
      await picker.fill(associate);
      await page.getByRole('option').filter({ hasText: associate }).click();
    }
    await uploadFile(form.locator('input#files'), {
      name: data.file, mimeType: 'text/plain', buffer: Buffer.from(data.name),
    });
  }

  async function contactFields(previous, next) {
    const form = formFor(page);
    if (previous) {
      const card = form.locator('.bg-card').filter({ hasText: previous.email });
      await card.locator('button.text-brand.border-brand:visible').click();
    } else {
      await form.getByRole('button', { name: /^Add contact$/i }).click();
    }
    const dialog = page.getByRole('dialog');
    await dialog.waitFor();
    const inputs = {
      name: dialog.locator('input#name, input[placeholder*="contact name" i], input[placeholder*="full name" i]'),
      email: dialog.locator('input#email, input[placeholder*="email" i]'),
      phone: phone(dialog),
      designation: dialog.locator('input#designation, input[placeholder*="designation" i]'),
    };
    for (const [key, input] of Object.entries(inputs)) {
      if (key === 'designation' && !(await input.count())) continue;
      if (previous) await expect(input).toHaveValue(previous[key]);
      if (next) {
        await input.fill(next[key]);
        await expect(input).toHaveValue(next[key]);
      }
    }
    if (next) {
      const name = previous ? /^(Save|Update)( changes| contact)?$/i : /^Add contact$/i;
      await dialog.getByRole('button', { name }).click();
      await expect(form).toContainText(next.email);
    } else {
      await page.keyboard.press('Escape');
    }
    await dialog.waitFor({ state: 'hidden' });
  }

  async function saveAndVerify(data) {
    onQA(page);
    const form = formFor(page);
    const name = detail ? /^Update changes$/i : /^Create company$/i;
    for (const key of fields)
      await expect(form.locator('input#' + key), key + ' before saving company').toHaveValue(data[key]);
    await form.getByRole('button', { name }).click();
    await form.waitFor({ state: 'hidden' });
    await test.step('Find one matching company and verify list columns', async () => {
      await page.goto(listUrl);
      onQA(page);
      await search().fill(data.name);
      const row = main.locator('tbody tr').filter({ has: page.getByText(data.name, { exact: true }) });
      await expect(row).toHaveCount(1);
      await expect(row).toContainText(data.email);
      await expect(row).toContainText(digits(data.phone));
      const columns = {
        'tax number': data.tax_number, locations: data.location['location name'], contacts: data.contact.name,
        tags: data.tag, 'associate user': associate, 'contact name': data.contact.name,
        'location name': data.location['location name'], 'asset name': data.asset['asset name'],
      };
      const headers = await row.locator('xpath=ancestor::table[1]//thead//th').allInnerTexts();
      const websiteIndex = headers.findIndex(label => label.trim().toLowerCase() === 'website');
      expect(websiteIndex, 'Website column in Companies list').toBeGreaterThanOrEqual(0);
      await expect(row.locator('td').nth(websiteIndex)).toContainText(data.website);
      // Capture both versions before editing. Report list discrepancies after dependent flows.
      for (const key of ['opening_balance', 'credit', 'debit']) {
        const index = headers.findIndex(h => h.trim().toLowerCase() === key.replace('_', ' '));
        expect(index, key + ' column').toBeGreaterThanOrEqual(0);
        balanceChecks.push({ company: data.name, key, expected: data[key],
          actual: (await row.locator('td').nth(index).innerText()).trim() });
      }
      const credit = headers.findIndex(h => h.trim().toLowerCase() === 'credit');
      await row.locator('td').nth(credit).evaluate(cell =>
        cell.scrollIntoView({ block: 'center', inline: 'center' }));
      balanceScreenshots.push({
        name: 'Company list ' + (data === initial ? 'after creation' : 'after editing') + ' - ' + data.name,
        body: await page.screenshot(),
      });
      for (const [index, label] of headers.entries()) {
        const value = columns[label.trim().toLowerCase()];
        if (value) await expect(row.locator('td').nth(index)).toContainText(value);
      }
      await expect(async () => {
        if (await row.isVisible())
          await row.getByText(data.name, { exact: true }).click({ timeout: 3000 });
        await main.getByRole('tab', exact('Overview')).waitFor({ timeout: 5000 });
      }).toPass({ timeout: 30000 });
      await main.getByText(data.email, { exact: true }).first().waitFor();
      onQA(page);
      if (detail) expect(new URL(page.url()).pathname).toBe(new URL(detail).pathname);
      else detail = page.url();
    });
    await test.step('Verify company, contact, location and asset on detail', async () => {
      await customer.openDetail(detail, data.email);
      await expect(main.getByRole('link', exact(data.website))).toBeVisible();
      await customer.verify(data, associate, 'Company detail');
      await main.getByRole('tab', exact('Contacts')).click();
      const panel = main.getByRole('tabpanel', exact('Contacts'));
      for (const value of [data.contact.name, data.contact.email, digits(data.contact.phone)]) {
        await expect(panel).toContainText(value);
      }
      await customer.openDetail(detail, data.email);
    });
    await test.step('Reopen the saved forms and compare persisted values', async () => {
      await customer.openEditForm(detail, data);
      await companyFields(data, true);
      await contactFields(data.contact);
      await related.verifySavedForms(data);
    });
  }

  test('01 Create company with contact, location and asset and verify saved data', async () => {
    const add = main.getByRole('button', exact('Add company'));
    await expect(async () => {
      if (await search().isVisible() && await add.isVisible()) await add.click({ timeout: 3000 });
      await formFor(page).waitFor({ timeout: 5000 });
    }).toPass({ timeout: 25000 });
    onQA(page);
    await companyFields(initial);
    await contactFields(null, initial.contact);
    await related.addLocation(initial);
    await related.addAsset(initial);
    await saveAndVerify(initial);
  });

  test('02 Edit the same company and related records and verify saved changes', async () => {
    await customer.openDetail(detail, initial.email);
    await customer.openEditForm(detail, initial);
    await companyFields(changed);
    await contactFields(initial.contact, changed.contact);
    await related.updateLocationAndAsset(initial, changed);
    await saveAndVerify(changed);
  });

  const flows = {
    Job: JobPage, AMC: TaskAmcPage, Task: TaskAmcPage, Visit: ActivityPage,
    Estimate: ActivityPage, Invoice: ActivityPage, Comments: ActivityPage, 'Follow-up': ActivityPage,
  };
  for (const [kind, factory] of Object.entries(flows)) {
    if (!isSelected(kind)) continue;
    const extra = kind === 'Estimate' ? ', clone, accept and convert to invoice' : '';
    test(kind + ' - create, verify, edit and verify' + extra, async () => {
      await customer.openDetail(detail, changed.email);
      expect(new URL(page.url()).pathname).toBe(new URL(detail).pathname);
      await expect(main.getByText(changed.name, { exact: true }).first()).toBeVisible();
      await factory(page).createAndEdit(changed, associate, kind);
    });
  }
  test('Company list balances match saved values after creation and editing', async () => {
    for (const shot of balanceScreenshots) {
      await test.info().attach(shot.name, { body: shot.body, contentType: 'image/png' });
    }
    expect(balanceChecks).toHaveLength(6);
    for (const { company, key, expected, actual } of balanceChecks) {
      expect.soft(actual.replace(/[₹,\s]/g, ''), company + ' ' + key).toMatch(
        new RegExp('^' + expected + '(?:[.]0+)?$'),
      );
    }
  });
});
