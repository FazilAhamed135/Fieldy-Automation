const { readFileSync, mkdirSync, writeFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseEnv } = require('node:util');
const { randomUUID, randomInt } = require('node:crypto');

delete process.env.DEBUG;
delete process.env.PWDEBUG;
const { chromium, expect } = require('@playwright/test');
const origin = 'https://automationcodex.getfieldy.com';
const exact = name => ({ name, exact: true });
let stage = 'checking QA configuration';

function onQA(page) {
  if (new URL(page.url()).origin !== origin) throw new Error();
}

async function openList(page) {
  stage = 'opening the Contact list';
  onQA(page);
  await page.getByRole('link', exact('Contact')).and(page.locator('[data-sidebar=menu-button]')).click();
  await page.getByRole('heading', { ...exact('Contacts'), level: 1 }).waitFor();
  await page.getByPlaceholder('Search contacts', { exact: true }).waitFor();
  await page.locator('main table').getByText('Full name', { exact: true }).waitFor();
}

function relatedData(id, revised, today) {
  const suffix = (revised ? 'B' : 'A') + id;
  const date = offset => {
    const d = new Date(today);
    d.setDate(d.getDate() + offset);
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  };
  const site = revised ? 'QA West Campus' : 'QA East Campus';
  return {
    location: {
      'location name': 'QA Site ' + suffix, location: site,
      'address line 1': revised ? '202 QA Avenue' : '101 QA Road',
      'address line 2': revised ? 'Suite B' : 'Suite A',
      city: revised ? 'Austin' : 'Bengaluru', state: revised ? 'Texas' : 'Karnataka',
      country: revised ? 'United States' : 'India', 'zip code': revised ? '78701' : '560001'
    },
    asset: {
      'asset name': 'QA Unit ' + suffix, 'asset location': site,
      description: 'Synthetic QA equipment ' + suffix, 'serial number': 'SN' + suffix,
      'model number': revised ? 'QA202' : 'QA101',
      manufacturer: revised ? 'QA West Works' : 'QA East Works',
      year: String(today.getFullYear() - (revised ? 2 : 1))
    },
    type: 'General', priority: revised ? 'Medium' : 'Low',
    installed: date(revised ? -3 : -7), expires: date(revised ? 28 : 21)
  };
}

const entry = (dialog, key) => dialog.getByPlaceholder('Enter ' + key, { exact: true });
const dayText = iso => iso.split('-').reverse().join('-');

async function setAssetDate(page, dialog, index, iso) {
  const trigger = dialog.getByRole('button', { name: /^(?:dd-mm-yyyy|\d{2}[-/]\d{2}[-/]\d{4})$/i }).nth(index);
  await trigger.click();
  const calendar = page.locator('[role=gridcell][data-day]:visible');
  await calendar.first().waitFor();
  const month = iso.slice(0, 7);
  for (let attempt = 0; attempt < 4; attempt++) {
    const current = (await calendar.nth(14).getAttribute('data-day')).slice(0, 7);
    if (current === month) break;
    const direction = current < month ? 'Next' : 'Previous';
    await page.locator('button[aria-label="Go to the ' + direction + ' Month"]:visible').click();
    await expect(calendar.nth(14)).not.toHaveAttribute('data-day', new RegExp('^' + current));
  }
  await page.locator('[role=gridcell][data-day="' + iso + '"]:visible button').click();
  await expect(trigger).toHaveText(dayText(iso));
}

async function assetOptions(page, dialog, data, editing) {
  for (const [id, value] of [['asset_type_id', data.type], ['criticality_id', data.priority]]) {
    stage = 'selecting asset ' + id;
    const picker = dialog.locator('#' + id);
    if ((await picker.innerText()).trim() !== value) {
      await picker.click();
      const listId = await page.locator('button#' + id + ':visible').getAttribute('aria-controls');
      if (!listId) throw new Error();
      // The modal hides the portaled listbox from the accessibility tree.
      const list = page.locator('[role="listbox"][id="' + listId + '"]:visible');
      const option = list.locator('[role="option"]:visible').filter({
        hasText: new RegExp('^' + value + '$')
      });
      await option.click();
    }
    await expect(picker).toHaveText(value);
  }
  stage = 'setting installation date';
  await setAssetDate(page, dialog, 0, data.installed);
  stage = 'setting warranty expiry';
  await setAssetDate(page, dialog, 1, data.expires);
  // Do not schedule messages to synthetic recipients.
  await expect(dialog.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
  if (!editing) {
    stage = 'generating the asset QR code';
    await dialog.getByRole('button', exact('Generate QR code')).click();
  }
  stage = 'adding synthetic asset image and document';
  const serial = data.asset['serial number'];
  const image = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#185891';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'white';
    ctx.font = 'bold 40px sans-serif';
    ctx.fillText('QA', 30, 80);
    return c.toDataURL().split(',')[1];
  });
  await dialog.locator('input[type=file][accept*="image"]').setInputFiles({
    name: serial + '.png', mimeType: 'image/png', buffer: Buffer.from(image, 'base64')
  });
  await dialog.locator('input[type=file][accept*=".txt"]').setInputFiles({
    name: serial + '.txt', mimeType: 'text/plain', buffer: Buffer.from('Synthetic asset ' + serial)
  });
}

async function openRelated(page, kind, original) {
  const form = formFor(page);
  const name = original?.[kind][kind + ' name'];
  stage = (original ? 'opening saved ' : 'adding ') + kind;
  onQA(page);
  if (!original) {
    await form.getByRole('button', exact('Add ' + kind)).click();
  } else {
    const heading = form.getByRole('heading', exact(name));
    await expect(heading).toHaveCount(1);
    // The related card has separate, unlabeled pencil and delete buttons.
    const card = form.locator('.bg-card').filter({ has: page.getByRole('heading', exact(name)) });
    const pencil = card.locator('button.text-brand.border-brand:visible').filter({ has: page.locator('svg') });
    await expect(pencil).toHaveCount(1);
    await pencil.click();
  }
  const dialog = page.getByRole('dialog').filter({ has: page.getByPlaceholder('Enter ' + kind + ' name') });
  await dialog.waitFor();
  if (original) {
    for (const [key, value] of Object.entries(original[kind])) {
      stage = 'checking persisted ' + kind + ' ' + key;
      await expect(entry(dialog, key)).toHaveValue(value);
    }
    if (kind === 'asset') {
      stage = 'checking persisted asset type, criticality, dates and warranty reminder';
      await expect(dialog.locator('#asset_type_id')).toHaveText(original.type);
      await expect(dialog.locator('#criticality_id')).toHaveText(original.priority);
      for (const date of [original.installed, original.expires]) {
        await dialog.getByText(dayText(date), { exact: true }).waitFor();
      }
      await expect(dialog.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    }
  }
  return dialog;
}

async function relatedForms(page, original, next) {
  for (const kind of ['location', 'asset']) {
    const dialog = await openRelated(page, kind, original);
    if (!next) {
      // Final readback: close without saving anything.
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      continue;
    }
    for (const [key, value] of Object.entries(next[kind])) {
      stage = 'filling ' + kind + ' ' + key;
      await entry(dialog, key).fill(value);
    }
    if (kind === 'asset') await assetOptions(page, dialog, next, !!original);
    for (const [key, value] of Object.entries(next[kind])) {
      stage = 'checking ' + kind + ' ' + key + ' before saving';
      await expect(entry(dialog, key)).toHaveValue(value);
    }
    stage = 'saving the ' + kind + ' on the Contact form';
    onQA(page);
    const save = original ? /^(?:Save|Update)(?: changes| location| asset)?$/i : 'Add ' + kind;
    await dialog.getByRole('button', { name: save, exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await formFor(page).getByText(next[kind][kind + ' name'], { exact: true }).waitFor();
  }
}

async function verifyRelatedDetail(page, data, phase) {
  const main = page.locator('main');
  for (const kind of ['location', 'asset']) {
    stage = phase + ': verifying ' + kind + ' on Contact Detail';
    const tab = kind === 'location' ? 'Locations' : 'Assets';
    await main.getByRole('tab', exact(tab)).click();
    const panel = main.getByRole('tabpanel', exact(tab));
    await panel.getByText(data[kind][kind + ' name'], { exact: true }).waitFor();
  }
  // Return to the original overview so nested controls cannot be mistaken for Contact Edit.
  await main.getByRole('tab', exact('Locations')).click();
}


function dataForRun() {
  const id = randomUUID().replaceAll('-', '').slice(0, 16);
  const today = new Date();
  const initial = {
    ...relatedData(id, false, today),
    name: 'QA Contact ' + id, email: 'qa-' + id + '@example.test',
    tax_number: 'QA' + id.slice(0, 10), opening_balance: '321', credit: '137', debit: '42',
    phone: '9' + randomInt(100000000, 1000000000),
    tag: 'qa-' + id, file: 'qa-' + id + '.txt'
  };
  const changed = { ...initial, ...relatedData(id, true, today),
    tax_number: 'QB' + id.slice(0, 10), opening_balance: '413',
    phone: '8' + initial.phone.slice(1), tag: 'revised-' + id, name: 'QA Revised ' + id,
    email: 'qa-revised-' + id + '@example.test', credit: '163', debit: '51' };
  return { initial, changed };
}

const fields = ['name', 'email', 'tax_number', 'opening_balance', 'credit', 'debit'];
const formFor = page => page.locator('main form').filter({ has: page.locator('input#name') });
async function qaAssociate(page, email) {
  stage = 'identifying the signed-in QA associate';
  const profile = page.locator('header button[aria-haspopup=menu], [data-sidebar=footer] button[aria-haspopup=menu]')
    .filter({ hasText: email });
  const lines = (await profile.innerText()).split('\n').map(line => line.trim()).filter(Boolean);
  if (lines.length < 3 || lines.at(-1).toLowerCase() !== email.toLowerCase()) throw new Error();
  return lines.at(-2);
}

function associatePattern(name) {
  const escaped = name.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
  return new RegExp('^' + escaped + '(?:\\s+\\([^()]+\\)(?:\\s+.*)?)?$', 'i');
}

async function addTag(form, tag, existingTag) {
  // Fieldy clears the placeholder when the first tag is present.
  const tags = existingTag
    ? form.getByText(existingTag, { exact: true }).locator('xpath=ancestor::*[input][1]/input')
    : form.getByPlaceholder('Type and press enter to add tags');
  await tags.fill(tag);
  // Prevent implicit Enter submission while adding the tag.
  await form.evaluate(f => {
    window.blockContactSubmit = e => { e.preventDefault(); e.stopImmediatePropagation(); };
    f.addEventListener('submit', window.blockContactSubmit, true);
  });
  await tags.press('Enter');
  await form.getByText(tag, { exact: true }).waitFor();
  await form.evaluate(f => f.removeEventListener('submit', window.blockContactSubmit, true));
}

async function create(page, data, associate) {
  stage = 'opening Add contact';
  await page.getByRole('link', exact('Add contact')).click();
  const form = formFor(page);
  await form.waitFor();
  for (const key of fields) {
    stage = 'filling ' + key;
    await form.locator('input#' + key).fill(data[key]);
  }
  stage = 'filling the contact number';
  await form.getByPlaceholder('Enter contact number', { exact: true }).fill(data.phone);
  stage = 'adding the tag';
  await addTag(form, data.tag);
  stage = 'selecting the unique QA associate';
  const picker = form.locator('#associate_users');
  await picker.click();
  await picker.fill(associate);
  const option = page.getByRole('option', { name: associatePattern(associate) });
  await expect(option).toHaveCount(1, { timeout: 10000 });
  await option.click();

  stage = 'creating the synthetic QA attachment';
  const outputDir = join(__dirname, 'test-results', 'fieldy-contact-e2e');
  mkdirSync(outputDir, { recursive: true });
  const filePath = join(outputDir, data.file);
  writeFileSync(filePath, 'Synthetic QA attachment only.\n', { flag: 'wx' });

  stage = 'attaching the QA text file';
  await form.locator('input#files[type="file"]').setInputFiles(filePath);
  await relatedForms(page, null, data);
  stage = 'checking contact identity before saving';
  await expect(form.locator('#name')).toHaveValue(data.name);
  await expect(form.locator('#email')).toHaveValue(data.email);
  stage = 'saving the new contact';
  onQA(page);
  await form.getByRole('button', exact('Create contact')).click();
  await form.waitFor({ state: 'hidden' });
}

async function openCreated(page, data) {
  stage = 'waiting for the saved contact or Contacts list';
  onQA(page);
  const main = page.locator('main');
  const search = main.getByPlaceholder('Search contacts', { exact: true });
  const emailLink = main.locator('a[href^="mailto:"]').and(page.getByText(data.email, { exact: true }));
  const isDetail = u => u.origin === origin && /\/contacts\/[^/]+\/?$/.test(u.pathname);
  // Save may already have opened Detail. Never navigate away just to search again.
  await search.or(emailLink).filter({ visible: true }).first().waitFor();
  if (!isDetail(new URL(page.url()))) {
    await search.waitFor();
    stage = 'waiting for the exact contact search to finish';
    await search.fill(data.email);
    await page.waitForURL(u => u.origin === origin && /\/contacts\/?$/.test(u.pathname) &&
      u.searchParams.get('search') === data.email, { waitUntil: 'commit' });
    stage = 'finding one saved row with the generated name and email';
    const row = main.locator('tbody tr')
      .filter({ has: page.getByText(data.name, { exact: true }) })
      .filter({ has: page.getByText(data.email, { exact: true }) });
    await expect(row).toHaveCount(1, { timeout: 15000 });
    await row.getByText(data.name, { exact: true }).click();
  }
  stage = 'confirming the generated contact on Detail';
  await page.waitForURL(isDetail, { waitUntil: 'commit' });
  await search.waitFor({ state: 'hidden' });
  await emailLink.waitFor();
  await main.getByText(data.name, { exact: true }).first().waitFor();
  onQA(page);
  return page.url();
}

async function verify(page, data, associate, phase) {
  onQA(page);
  const main = page.locator('main');
  const values = { name: data.name, email: data.email, 'tax number': 'Tax number: ' + data.tax_number,
    tag: data.tag };
  stage = phase + ': verifying the associated user';
  const association = main.getByText('Associate user:', { exact: true }).locator('..');
  await association.getByText(associatePattern(associate)).first().waitFor();
  for (const [key, value] of Object.entries(values)) {
    stage = phase + ': verifying ' + key + ' on detail page';
    await main.getByText(value, { exact: true }).filter({ visible: true }).first().waitFor();
  }
  stage = phase + ': verifying phone';
  const digits = data.phone.split('').join('[- ()\\s]*');
  await main.getByText(new RegExp('^(?:\\+?91[- ()\\s]*)?' + digits + '$')).first().waitFor();
  for (const key of ['opening_balance', 'credit', 'debit']) {
    stage = phase + ': verifying ' + key;
    const label = key.replace('_', ' ');
    const block = main.getByText(new RegExp('^' + label + ':?$', 'i')).locator('..');
    await expect(block).toHaveText(new RegExp('^' + label + ':?\\s*(?:₹|INR|Rs\\.?)?\\s*' +
      data[key] + '(?:\\.0+)?$', 'i'), { timeout: 10000 });
  }
  await verifyRelatedDetail(page, data, phase);
}

async function edit(page, detail, initial, changed) {
  stage = 'opening Edit on the verified detail page';
  onQA(page);
  if (new URL(page.url()).pathname !== new URL(detail).pathname) throw new Error();
  const main = page.locator('main');
  // The pencil is icon-only. Confirm its own tooltip before clicking.
  await main.getByText(initial.email, { exact: true }).first().waitFor();
  const pencil = main.locator('button.text-brand-700:visible').filter({ has: page.locator('svg') });
  await expect(pencil).toHaveCount(1);
  await pencil.hover();
  await expect(pencil).toHaveAccessibleDescription('Edit', { timeout: 10000 });
  await pencil.click();
  stage = 'waiting for the Contact Edit form';
  await formFor(page).getByRole('button', exact('Update changes')).waitFor();
  const form = formFor(page);
  stage = 'confirming the generated identity in the Edit form';
  onQA(page);
  await expect(form.locator('#name')).toHaveValue(initial.name);
  await expect(form.locator('#email')).toHaveValue(initial.email);
  await expect(form.locator('#tax_number')).toHaveValue(initial.tax_number);
  await relatedForms(page, initial, changed);
  if (!changed) return;
  stage = 'editing contact phone';
  const phone = form.getByPlaceholder('Enter contact number', { exact: true });
  await phone.fill(changed.phone);
  await phone.blur();
  await expect(phone).toHaveValue(changed.phone);
  stage = 'adding the revised contact tag';
  await addTag(form, changed.tag, initial.tag);
  for (const key of fields.filter(k => initial[k] !== changed[k])) {
    stage = 'editing ' + key;
    await form.locator('#' + key).fill(changed[key]);
  }
  stage = 'saving only the verified contact';
  onQA(page);
  await expect(form.locator('#tax_number')).toHaveValue(changed.tax_number);
  await expect(form.locator('#email')).toHaveValue(changed.email);
  await form.getByRole('button', exact('Update changes')).click();
  await form.waitFor({ state: 'hidden' });
  stage = 'reopening the original detail URL';
  await page.goto(detail, { waitUntil: 'domcontentloaded' });
  await page.waitForURL(detail);
}

async function run() {
  if (process.env.FIELDY_ENABLE_WRITES !== 'yes' || !process.argv.includes('--create-edit')) {
    console.log('Skipped: Contact writes disabled.');
    return;
  }
  const env = parseEnv(readFileSync(join(__dirname, '.env'), 'utf8'));
  const url = new URL(env.FIELDY_URL || '/', origin);
  if (url.origin !== origin || url.username || url.password ||
      !env.FIELDY_EMAIL?.trim() || !env.FIELDY_PASSWORD) throw new Error();

  const { initial, changed } = dataForRun();
  stage = 'starting Chromium';
  const browser = await chromium.launch({ headless: !process.argv.includes('--headed') });
  try {
    const page = await browser.newPage();
    page.setDefaultTimeout(15000);
    stage = 'opening the approved QA login';
    await page.goto(url.href, { waitUntil: 'domcontentloaded' });
    await page.waitForURL(u => u.origin === origin && u.pathname === '/login',
      { waitUntil: 'domcontentloaded' });
    stage = 'signing in';
    await page.locator('input#email').fill(env.FIELDY_EMAIL.trim());
    await page.locator('input#password').fill(env.FIELDY_PASSWORD);
    await page.getByRole('button', exact('Sign in')).click();
    stage = 'verifying Dashboard';
    await page.waitForURL(u => u.origin === origin && u.pathname !== '/login',
      { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', exact('Dashboard')).first().waitFor();
    await openList(page);
    const associate = env.FIELDY_QA_ASSOCIATE?.trim() || await qaAssociate(page, env.FIELDY_EMAIL.trim());
    await create(page, initial, associate);
    const detail = await openCreated(page, initial);
    await verify(page, initial, associate, 'After creation');
    await edit(page, detail, initial, changed);
    await verify(page, changed, associate, 'After reopening');
    await edit(page, detail, changed, null);
    console.log('PASS - Contact, location and asset creation and persisted edits verified.');
  } finally {
    await browser.close();
  }
}

run().catch(() => {
  console.error('FAIL - ' + stage);
  process.exitCode = 1;
});
