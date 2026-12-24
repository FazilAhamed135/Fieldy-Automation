const { expect } = require('@playwright/test');
const { exact, origin, onQA, formFor } = require('../utils/fieldy');
const { join } = require('node:path');
const { mkdirSync, writeFileSync } = require('node:fs');
const { addTag } = require('./formControls');

function ContactPage(page, progress, related) {
  async function openList() {
    progress.stage = 'opening the Contact list';
    onQA(page);
    await page
      .getByRole('link', { name: /^(Contact|Individual)$/ })
      .and(page.locator('a[href$="/customer/contacts"], [data-sidebar=menu-button]'))
      .click();
    await page.getByRole('heading', { name: /^(Contacts?|Individuals?)$/i, level: 1 }).waitFor();
    await page.getByPlaceholder(/^Search (contacts?|individuals?)/i).waitFor();
    await page.locator('main table').getByText('Full name', { exact: true }).waitFor();
  }
  const fields = ['name', 'email', 'tax_number', 'opening_balance', 'credit', 'debit'];
  async function qaAssociate(email) {
    progress.stage = 'identifying the signed-in QA associate';
    const profile = page
      .locator(
        'header button[aria-haspopup=menu], [data-sidebar=footer] button[aria-haspopup=menu]',
      )
      .filter({ hasText: email });
    const lines = (await profile.innerText())
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    if (lines.length < 3 || lines.at(-1).toLowerCase() !== email.toLowerCase()) throw new Error();
    return lines.at(-2);
  }

  function associatePattern(name) {
    const escaped = name.replace(/[.*+?^$()|[\]\\]/g, '\\$&');
    return new RegExp('^' + escaped + '(?:\\s+\\([^()]+\\)(?:\\s+.*)?)?$', 'i');
  }

  async function fillContactForm(data, associate) {
    progress.stage = 'opening Add contact';
    await page.getByRole('link', { name: /^Add (contact|individual)$/i }).click();
    const form = formFor(page);
    await form.waitFor();
    for (const key of fields) {
      progress.stage = 'filling ' + key;
      await form.locator('input#' + key).fill(data[key]);
    }
    progress.stage = 'filling the contact number';
    await form.getByPlaceholder('Enter contact number', { exact: true }).fill(data.phone);
    progress.stage = 'adding the tag';
    await addTag(form, data.tag);
    progress.stage = 'selecting the unique QA associate';
    const picker = form.locator('#associate_users');
    await picker.click();
    await picker.fill(associate);
    const option = page.getByRole('option', { name: associatePattern(associate) });
    await expect(option).toHaveCount(1, { timeout: 10000 });
    await option.click();

    progress.stage = 'creating the synthetic QA attachment';
    const outputDir = join(__dirname, '..', 'test-results', 'fieldy-contact-e2e');
    mkdirSync(outputDir, { recursive: true });
    const filePath = join(outputDir, data.file);
    writeFileSync(filePath, 'Synthetic QA attachment only.\n', { flag: 'wx' });

    progress.stage = 'attaching the QA text file';
    await form.locator('input#files[type="file"]').setInputFiles(filePath);
  }

  async function saveContact(data) {
    const form = formFor(page);
    progress.stage = 'checking contact identity before saving';
    await expect(form.locator('#name')).toHaveValue(data.name);
    await expect(form.locator('#email')).toHaveValue(data.email);
    progress.stage = 'saving the new contact';
    onQA(page);
    await form.getByRole('button', { name: /^Create (contact|individual)$/i }).click();
    await form.waitFor({ state: 'hidden' });
  }

  async function openCreated(data) {
    progress.stage = 'waiting for the saved contact or Contacts list';
    onQA(page);
    const main = page.locator('main');
    const search = main.getByPlaceholder(/^Search (contacts?|individuals?)/i);
    const emailLink = main
      .locator('a[href^="mailto:"]')
      .and(page.getByText(data.email, { exact: true }));
    const isDetail = (u) => u.origin === origin && /\/contacts\/[^/]+\/?$/.test(u.pathname);
    // Save may already have opened Detail. Never navigate away just to search again.
    await search.or(emailLink).filter({ visible: true }).first().waitFor();
    if (!isDetail(new URL(page.url()))) {
      await search.waitFor();
      progress.stage = 'waiting for the exact contact search to finish';
      await search.fill(data.email);
      await page.waitForURL(
        (u) =>
          u.origin === origin &&
          /\/contacts\/?$/.test(u.pathname) &&
          u.searchParams.get('search') === data.email,
        { waitUntil: 'commit' },
      );
      progress.stage = 'finding one saved row with the generated name and email';
      const row = main
        .locator('tbody tr')
        .filter({ has: page.getByText(data.name, { exact: true }) })
        .filter({ has: page.getByText(data.email, { exact: true }) });
      await expect(row).toHaveCount(1, { timeout: 15000 });
      await row.getByText(data.name, { exact: true }).click();
    }
    progress.stage = 'confirming the generated contact on Detail';
    await page.waitForURL(isDetail, { waitUntil: 'commit' });
    await search.waitFor({ state: 'hidden' });
    await emailLink.waitFor();
    await main.getByText(data.name, { exact: true }).first().waitFor();
    onQA(page);
    return page.url();
  }

  async function verify(data, associate, phase) {
    onQA(page);
    const main = page.locator('main');
    const values = {
      name: data.name,
      email: data.email,
      'tax number': 'Tax number: ' + data.tax_number,
      tag: data.tag,
    };
    progress.stage = phase + ': verifying the associated user';
    const association = main.getByText('Associate user:', { exact: true }).locator('..');
    await association.getByText(associatePattern(associate)).first().waitFor();
    for (const [key, value] of Object.entries(values)) {
      progress.stage = phase + ': verifying ' + key + ' on detail page';
      await main.getByText(value, { exact: true }).filter({ visible: true }).first().waitFor();
    }
    progress.stage = phase + ': verifying phone';
    const digits = data.phone.split('').join('[- ()\\s]*');
    await main
      .getByText(new RegExp('^(?:\\+?91[- ()\\s]*)?' + digits + '$'))
      .first()
      .waitFor();
    for (const key of ['opening_balance', 'credit', 'debit']) {
      progress.stage = phase + ': verifying ' + key;
      const label = key.replace('_', ' ');
      const block = main.getByText(new RegExp('^' + label + ':?$', 'i')).locator('..');
      await expect(block).toHaveText(
        new RegExp('^' + label + ':?\\s*(?:₹|INR|Rs\\.?)?\\s*' + data[key] + '(?:\\.0+)?$', 'i'),
        { timeout: 10000 },
      );
    }
    await related.verifyRelatedDetail(data, phase);
  }

  async function openEditForm(detail, initial) {
    progress.stage = 'opening Edit on the verified detail page';
    onQA(page);
    if (new URL(page.url()).pathname !== new URL(detail).pathname)
      throw new Error('The current contact URL does not match the saved contact.');
    const main = page.locator('main');
    // The pencil is icon-only. Confirm its own tooltip before clicking.
    await main.getByText(initial.email, { exact: true }).first().waitFor();
    const pencil = main
      .locator(initial.parentType === 'company' ? 'button.text-brand.border-brand:visible' : 'button.text-brand-700:visible')
      .filter({ has: page.locator('svg') });
    const edit = initial.parentType === 'company' ? pencil.first() : pencil;
    await expect(edit).toHaveCount(1);
    await edit.hover();
    await expect(edit).toHaveAccessibleDescription('Edit', { timeout: 10000 });
    await edit.click();
    progress.stage = 'waiting for the Contact Edit form';
    await formFor(page).getByRole('button', exact('Update changes')).waitFor();
    const form = formFor(page);
    progress.stage = 'confirming the generated identity in the Edit form';
    onQA(page);
    await expect(form.locator('#name')).toHaveValue(initial.name);
    await expect(form.locator('#email')).toHaveValue(initial.email);
    await expect(form.locator('#tax_number')).toHaveValue(initial.tax_number);
    return form;
  }

  async function verifySavedForm(detail, contact) {
    await openEditForm(detail, contact);
    await related.verifySavedForms(contact);
  }

  async function edit(detail, initial, changed) {
    const form = await openEditForm(detail, initial);
    await related.updateLocationAndAsset(initial, changed);
    progress.stage = 'editing contact phone';
    const phone = form.getByPlaceholder('Enter contact number', { exact: true });
    await phone.fill(changed.phone);
    await phone.blur();
    await expect(phone).toHaveValue(changed.phone);
    progress.stage = 'adding the revised contact tag';
    await addTag(form, changed.tag, initial.tag);
    for (const key of fields.filter((k) => initial[k] !== changed[k])) {
      progress.stage = 'editing ' + key;
      await form.locator('#' + key).fill(changed[key]);
    }
    progress.stage = 'saving only the verified contact';
    onQA(page);
    await expect(form.locator('#tax_number')).toHaveValue(changed.tax_number);
    await expect(form.locator('#email')).toHaveValue(changed.email);
    await form.getByRole('button', exact('Update changes')).click();
    await form.waitFor({ state: 'hidden' });
    progress.stage = 'reopening the original detail URL';
    await page.goto(detail, { waitUntil: 'domcontentloaded' });
    await page.waitForURL(detail);
  }
  async function openDetail(detail, email) {
    await page.goto(detail);
    onQA(page);
    await page.locator('main').getByText(email, { exact: true }).first().waitFor();
  }

  return {
    openList,
    qaAssociate,
    fillContactForm,
    verifySavedForm,
    saveContact,
    openCreated,
    verify,
    openEditForm,
    edit,
    openDetail,
  };
}

module.exports = { ContactPage };
