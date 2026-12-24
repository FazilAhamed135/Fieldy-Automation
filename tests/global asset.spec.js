const { test } = require('../fixtures/baseFixture');
const { expect } = require('@playwright/test');
const { readFile } = require('node:fs/promises');
const { env, writes } = require('../utils/environment');
const { exact, onQA } = require('../utils/fieldy');
const { dataForRun } = require('../test-data/contactData');
const { dayText, setAssetDate, uploadFile } = require('../pages/formControls');
const { ContactPage } = require('../pages/ContactPage');
const { JobPage } = require('../pages/JobPage');
const { ActivityPage } = require('../pages/ActivityPage');

const button = (scope, label) => scope.getByRole('button', exact(label));
const text = (scope, value) => scope.getByText(value, { exact: true });
const panel = (page, name) => page.getByRole('tabpanel', exact(name));

async function tab(page, name) {
  await page.getByRole('tab', exact(name)).click();
  const target = panel(page, name);
  await expect(target).toBeVisible();
  return target;
}

async function openAssets(page) {
  onQA(page);
  await page.getByRole('link', exact('Asset')).click();
  await page.getByPlaceholder('Search assets').waitFor();
  await page.getByRole('columnheader', { name: /Asset name/i }).waitFor();
  onQA(page);
  return page.url();
}

async function inlineCustomer(page, kind, data) {
  const dialog = page.getByRole('dialog', exact('Add ' + kind.toLowerCase()));
  const company = kind === 'Company';
  await dialog.getByPlaceholder(company ? 'Enter company name' : 'Enter full name').fill(data.name);
  await dialog.getByPlaceholder(/^Enter email( address)?$/i).fill(data.email);
  await dialog.getByPlaceholder('Enter contact number').fill(data.phone);
  if (company) {
    await dialog.getByPlaceholder('Enter website').fill('https://qa-' + data.id + '.example.test');
    await dialog.getByPlaceholder('Enter tax number').fill(data.tax_number);
  }
  await uploadFile(dialog.locator('input[type=file]'), {
    name: data.id.slice(0, 8) + '.txt', mimeType: 'text/plain', buffer: Buffer.from(data.name),
  });
  if (company) {
    await button(dialog, 'Add contact').click();
    data.person = dataForRun().initial;
    await inlineCustomer(page, 'Contact', data.person);
    await expect(dialog).toContainText(data.person.email);
  }
  onQA(page);
  await button(dialog, 'Add ' + kind.toLowerCase()).click();
  await dialog.waitFor({ state: 'hidden' });
}

async function selectCustomer(page, kind, inline) {
  const main = page.locator('main');
  if (kind === 'Lead') {
    await button(main, 'Create asset').waitFor();
    const options = main.getByRole('radiogroup').first();
    await expect(options).toContainText('Company');
    test.skip(!(await options.getByRole('radio', exact('Lead')).count()),
      'Global Asset does not offer Lead under Select customer in this workspace.');
  }
  await main.getByRole('radio', exact(kind)).click();
  await main.getByRole('button', { name: new RegExp('^Select ' + kind + ' name$', 'i') }).click();
  const picker = page.getByRole('dialog', exact('Select ' + kind));
  await picker.waitFor();
  let customer;
  if (inline) {
    customer = dataForRun().initial;
    customer.name = 'QA Asset ' + kind + ' ' + customer.id.slice(0, 8);
    await button(picker, 'Add ' + kind).click();
    await inlineCustomer(page, kind, customer);
    await button(main, customer.name).or(picker).first().waitFor();
  }
  if (!inline || await picker.isVisible()) {
    const prefix = { Company: 'QA West', Contact: 'QA Revised', Lead: 'QA Lead' }[kind];
    const search = picker.getByRole('textbox');
    await search.fill(inline ? customer.email : prefix);
    const choice = inline ? text(picker, customer.name)
      : picker.getByText(new RegExp('^' + prefix + ' [a-f0-9]{16}$')).first();
    await expect(choice, 'Select a synthetic ' + kind + ' from a previous lifecycle run').toBeVisible();
    if (!inline) {
      const name = (await choice.innerText()).trim();
      const id = name.split(' ').at(-1);
      customer = { name, email: (kind === 'Lead' ? 'qa-' : 'qa-revised-') + id + '@example.test' };
      await expect(picker).toContainText(customer.email);
    }
    await choice.click();
    await button(picker, 'Select ' + kind).click();
  }
  await expect(button(main, customer.name)).toBeVisible();
  return customer;
}

async function fillAsset(page, data) {
  const main = page.locator('main');
  for (const [key, value] of Object.entries(data.asset)) {
    const field = main.getByPlaceholder('Enter ' + key, { exact: true });
    await field.fill(value);
    await expect(field).toHaveValue(value);
  }
  for (const [label, value] of [['Asset Type', data.type], ['Criticality', data.priority]]) {
    const picker = main.getByRole('combobox', exact(label));
    await picker.click();
    await page.getByRole('option', exact(value)).click();
    await expect(picker).toHaveText(value);
  }
  await button(main, 'Generate QR code').click();
  await setAssetDate(page, main, 0, data.installed);
  await setAssetDate(page, main, 1, data.expires);
  await expect(main.getByRole('switch')).not.toBeChecked();
  const image = await page.evaluate(id => {
    const canvas = document.createElement('canvas');
    canvas.width = 224;
    canvas.height = 128;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#145388';
    ctx.fillRect(0, 0, 224, 128);
    ctx.fillStyle = 'white';
    ctx.font = 'bold 24px sans-serif';
    ctx.fillText('QA ' + id, 12, 74);
    return canvas.toDataURL().split(',')[1];
  }, data.id.slice(0, 8));
  data.image = Buffer.from(image, 'base64');
  await uploadFile(main.locator('input[type=file][accept*="image"]'), {
    name: data.id.slice(0, 8) + '.png', mimeType: 'image/png', buffer: data.image,
  });
  await uploadFile(main.locator('input#files'), {
    name: data.file, mimeType: 'text/plain', buffer: Buffer.from(data.assetName),
  });
  await expect(main).toContainText(data.file);
  await expect(main.locator('#name')).toHaveValue(data.assetName);
}

async function verifyAsset(page, list, data, customer, checkActivity) {
  await page.goto(list);
  onQA(page);
  const main = page.locator('main');
  // The initial list renders a temporary Name column before loading the asset layout.
  await main.getByRole('columnheader', { name: /Asset name/i }).waitFor();
  await main.getByPlaceholder('Search assets').fill(data.assetName);
  const row = main.locator('tbody tr').filter({ has: text(page, data.assetName) });
  await expect(row).toHaveCount(1, { timeout: 25000 });
  const headers = (await main.locator('thead th').allInnerTexts()).map(s => s.trim().toLowerCase());
  const cell = label => {
    const index = headers.indexOf(label);
    expect(index, label + ' column').toBeGreaterThanOrEqual(0);
    return row.locator('td').nth(index);
  };
  const values = {
    ...data.asset, 'asset type': data.type, criticality: data.priority,
    'installation date': dayText(data.installed), 'warranty expiry date': dayText(data.expires),
  };
  const columns = { ...values, customer: customer.name, 'customer email': customer.email, status: 'Active' };
  if (customer.phone) columns['customer phone'] = customer.phone;
  const contact = customer.person || (data.kind === 'Contact' ? customer : null);
  if (contact) {
    columns['contact name'] = contact.name;
    columns['contact email'] = contact.email;
    if (contact.phone) columns['contact phone'] = contact.phone;
  }
  for (const [label, value] of Object.entries(columns)) {
    await expect(cell(label), label).toContainText(value);
  }
  const assetId = (await cell('asset id').innerText()).trim();
  expect(assetId).toMatch(/\d/);
  await expect(async () => {
    if (await row.isVisible()) await text(row, data.assetName).click({ timeout: 3000 });
    await panel(page, 'Overview').waitFor({ timeout: 5000 });
  }).toPass({ timeout: 30000 });
  onQA(page);
  const overview = panel(page, 'Overview');
  await expect(overview.getByRole('heading', exact(data.assetName))).toBeVisible();
  await expect(overview).toContainText('ID: ' + assetId);
  await expect(overview.getByRole('link', exact(customer.name))).toBeVisible();
  for (const [label, value] of Object.entries(values)) {
    if (label === 'asset name') continue;
    if (label === 'asset location') await expect(overview).toContainText(value);
    else {
      const heading = overview.getByRole('heading', { name: new RegExp('^' + label + ':$', 'i') });
      await expect(heading.locator('..')).toContainText(value);
    }
  }
  await expect(overview.getByRole('heading', exact('Warranty Reminder:')).locator('..')).toContainText('-');
  await expect(overview.getByRole('img', exact('QR Code'))).toBeVisible();
  if (!checkActivity) return page.url();
  const images = await tab(page, 'Images');
  const image = images.locator('img');
  await expect(image).toHaveCount(1);
  await expect.poll(() => image.evaluate(e => [e.naturalWidth, e.naturalHeight])).toEqual([224, 128]);
  const savedImage = await page.request.get(await image.evaluate(e => e.currentSrc));
  expect(savedImage.ok()).toBeTruthy();
  // The CDN re-encodes uploads. Compare the visible, run-specific white lettering.
  const overlap = await page.evaluate(async ([original, stored]) => {
    async function mask(encoded) {
      const bitmap = await createImageBitmap(new Blob([Uint8Array.from(atob(encoded), c => c.charCodeAt(0))]));
      const canvas = new OffscreenCanvas(224, 128);
      const ctx = canvas.getContext('2d');
      ctx.drawImage(bitmap, 0, 0);
      return ctx.getImageData(0, 0, 224, 128).data.filter((_, i) => i % 4 === 1);
    }
    const a = await mask(original);
    const b = await mask(stored);
    let intersection = 0, union = 0;
    for (let i = 0; i < a.length; i++) {
      if (a[i] > 170 || b[i] > 170) union++;
      if (a[i] > 170 && b[i] > 170) intersection++;
    }
    return intersection / union;
  }, [data.image.toString('base64'), (await savedImage.body()).toString('base64')]);
  expect(overlap, 'Uploaded asset identifier matches saved image').toBeGreaterThan(0.95);
  const files = await tab(page, 'Files');
  await expect(files).toContainText(data.file);
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    files.getByRole('button').click(),
  ]);
  expect(download.suggestedFilename().endsWith(data.file)).toBe(true);
  expect(await readFile(await download.path(), 'utf8')).toBe(data.assetName);
  await download.delete();
  const history = await tab(page, 'History');
  await expect(history).toContainText('Asset has been created.');
  await expect(history).toContainText(data.associate);
  await tab(page, 'Overview');
  return page.url();
}

test.describe('Global Asset', () => {
  test.describe.configure({ timeout: 420000 });
  test.skip(!writes || (process.env.FIELDY_SMOKE_MODE || 'all') !== 'all', 'Requires full write mode');

  for (const [kind, inline, job] of [
    ['Contact', false, 'detail'],
    ['Company', false, null],
    ['Lead', false, null],
    ['Contact', true, 'create'],
    ['Company', true, null],
  ]) {
    const label = (inline ? 'new ' : 'existing ') + kind;
    test(label + ' | ' + (job === 'create' ? 'Create job for asset' : 'Create asset') +
      (job === 'detail' ? ', Jobs, Comments and Follow up' : ''), async ({ page }) => {
      page.setDefaultTimeout(30000);
      const data = dataForRun().initial;
      data.assetName = data.asset['asset name'] = 'QA Global ' + data.id.slice(0, 10);
      data.file = data.id.slice(0, 8) + '.txt';
      data.kind = kind;
      data.parentType = 'asset';
      if (job) data.associate = env.FIELDY_QA_ASSOCIATE?.trim() ||
        await ContactPage(page, {}).qaAssociate(env.FIELDY_EMAIL.trim());
      const list = await openAssets(page);
      await page.getByRole('link', exact('Add asset')).click();
      await page.getByPlaceholder('Enter asset name', { exact: true }).waitFor();
      onQA(page);
      const customer = await test.step('Link ' + label, () => selectCustomer(page, kind, inline));
      data.name = customer.name;
      await test.step('Fill asset, QR code, dates, image and file', () => fillAsset(page, data));
      onQA(page);
      const direct = job === 'create';
      await button(page, direct ? 'Create job for asset' : 'Create asset').click();
      await page.getByPlaceholder('Enter asset name', { exact: true }).waitFor({ state: 'hidden' });
      if (direct) await page.locator('main #title').waitFor();
      // Keep the direct job form open while independently checking the persisted asset.
      const view = direct ? await page.context().newPage() : page;
      let detail;
      try {
        const checkActivity = job === 'detail';
        detail = await test.step(checkActivity ? 'Verify list, overview, images, files and history' : 'Verify list and overview',
          () => verifyAsset(view, list, data, customer, checkActivity));
      } finally {
        if (direct) await view.close();
      }
      if (job) {
        await test.step('Create and verify the asset job in the Jobs tab and job detail', () =>
          JobPage(page).createForAsset(data, data.associate, direct ? detail : undefined));
      }
      if (job === 'detail') {
        for (const kind of ['Comments', 'Follow-up']) {
          await page.goto(detail);
          await test.step(kind + ' creation, update and persistence', () =>
            ActivityPage(page).createAndEdit(data, data.associate, kind));
        }
      }
    });
  }
});
