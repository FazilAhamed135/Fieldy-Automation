const { expect } = require('@playwright/test');
const { exact, origin, onQA, formFor } = require('../utils/fieldy');
const { dayText, setAssetDate } = require('./formControls');

function LocationAssetPage(page, progress) {
  const entry = (dialog, key) => dialog.getByPlaceholder('Enter ' + key, { exact: true });
  async function assetOptions(dialog, data, editing) {
    for (const [id, value] of [
      ['asset_type_id', data.type],
      ['criticality_id', data.priority],
    ]) {
      progress.stage = 'selecting asset ' + id;
      const picker = dialog.locator('#' + id);
      if ((await picker.innerText()).trim() !== value) {
        await picker.click();
        const listId = await page
          .locator('button#' + id + ':visible')
          .getAttribute('aria-controls');
        if (!listId) throw new Error();
        // The modal hides the portaled listbox from the accessibility tree.
        const list = page.locator('[role="listbox"][id="' + listId + '"]:visible');
        const option = list.locator('[role="option"]:visible').filter({
          hasText: new RegExp('^' + value + '$'),
        });
        await option.click();
      }
      await expect(picker).toHaveText(value);
    }
    progress.stage = 'setting installation date';
    await setAssetDate(page, dialog, 0, data.installed);
    progress.stage = 'setting warranty expiry';
    await setAssetDate(page, dialog, 1, data.expires);
    // Do not schedule messages to synthetic recipients.
    await expect(dialog.getByRole('switch')).toHaveAttribute('aria-checked', 'false');
    if (!editing) {
      progress.stage = 'generating the asset QR code';
      await dialog.getByRole('button', exact('Generate QR code')).click();
    }
    progress.stage = 'adding synthetic asset image and document';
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
      name: serial + '.png',
      mimeType: 'image/png',
      buffer: Buffer.from(image, 'base64'),
    });
    await dialog.locator('input[type=file][accept*=".txt"]').setInputFiles({
      name: serial + '.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Synthetic asset ' + serial),
    });
  }

  async function openRelated(kind, original) {
    const form = formFor(page);
    const name = original?.[kind][kind + ' name'];
    progress.stage = (original ? 'opening saved ' : 'adding ') + kind;
    onQA(page);
    if (!original) {
      await form.getByRole('button', exact('Add ' + kind)).click();
    } else {
      const heading = form.getByRole('heading', exact(name));
      await expect(heading).toHaveCount(1);
      // The related card has separate, unlabeled pencil and delete buttons.
      const card = form.locator('.bg-card').filter({ has: page.getByRole('heading', exact(name)) });
      const pencil = card
        .locator('button.text-brand.border-brand:visible')
        .filter({ has: page.locator('svg') });
      await expect(pencil).toHaveCount(1);
      await pencil.click();
    }
    const dialog = page
      .getByRole('dialog')
      .filter({ has: page.getByPlaceholder('Enter ' + kind + ' name') });
    await dialog.waitFor();
    if (original) {
      for (const [key, value] of Object.entries(original[kind])) {
        progress.stage = 'checking persisted ' + kind + ' ' + key;
        await expect(entry(dialog, key)).toHaveValue(value);
      }
      if (kind === 'asset') {
        progress.stage = 'checking persisted asset type, criticality, dates and warranty reminder';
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

  async function saveForm(kind, next, original) {
    const dialog = await openRelated(kind, original);
    for (const [key, value] of Object.entries(next[kind])) {
      progress.stage = 'filling ' + kind + ' ' + key;
      await entry(dialog, key).fill(value);
    }
    if (kind === 'asset') await assetOptions(dialog, next, !!original);
    for (const [key, value] of Object.entries(next[kind])) {
      progress.stage = 'checking ' + kind + ' ' + key + ' before saving';
      await expect(entry(dialog, key)).toHaveValue(value);
    }
    progress.stage = 'saving the ' + kind + ' on the Contact form';
    onQA(page);
    const save = original ? /^(?:Save|Update)(?: changes| location| asset)?$/i : 'Add ' + kind;
    await dialog.getByRole('button', { name: save, exact: true }).click();
    await dialog.waitFor({ state: 'hidden' });
    await formFor(page)
      .getByText(next[kind][kind + ' name'], { exact: true })
      .waitFor();
  }

  async function addLocation(contact) {
    await saveForm('location', contact);
  }

  async function addAsset(contact) {
    await saveForm('asset', contact);
  }

  async function updateLocationAndAsset(original, updated) {
    await saveForm('location', updated, original);
    await saveForm('asset', updated, original);
  }

  async function verifySavedForms(contact) {
    for (const kind of ['location', 'asset']) {
      // Opening the form checks its saved values. Escape leaves them unchanged.
      const dialog = await openRelated(kind, contact);
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
    }
  }

  async function verifyRelatedDetail(data, phase) {
    const main = page.locator('main');
    for (const kind of ['location', 'asset']) {
      progress.stage = phase + ': verifying ' + kind + ' on Contact Detail';
      const tab = kind === 'location' ? 'Locations' : 'Assets';
      await main.getByRole('tab', exact(tab)).click();
      const panel = main.getByRole('tabpanel', exact(tab));
      await panel.getByText(data[kind][kind + ' name'], { exact: true }).waitFor();
    }
    // Return to the original overview so nested controls cannot be mistaken for Contact Edit.
    await main.getByRole('tab', exact('Locations')).click();
  }

  return { addLocation, addAsset, updateLocationAndAsset, verifySavedForms, verifyRelatedDetail };
}

module.exports = { LocationAssetPage };
