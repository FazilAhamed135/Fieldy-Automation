const { origin, writes } = require('../utils/environment');
const { expect } = require('@playwright/test');
const { exact } = require('../utils/fieldy');
const { setAssetDate: setDate } = require('./formControls');
const display = (iso) => iso.split('-').reverse().join('-');

function ActivityPage(page) {
  async function createAndEdit(contact, associate, kind) {
    const detail = new URL(page.url());
    const main = page.locator('main');
    const id = contact.id.slice(0, 8);
    const today = new Date();
    const day = (offset) => {
      const d = new Date(today);
      d.setDate(d.getDate() + offset);
      return [d.getFullYear(), d.getMonth() + 1, d.getDate()]
        .map((n) => String(n).padStart(2, '0'))
        .join('-');
    };
    function guard() {
      expect(detail.origin).toBe(origin);
      expect(new URL(page.url()).origin).toBe(detail.origin);
      expect(writes).toBe(true);
    }
    async function tab(name) {
      guard();
      await page.goto(detail.href);
      const identity = contact.assetName ?? contact.email;
      await main.getByText(identity, { exact: true }).first().waitFor();
      await main.getByRole('tab', exact(name)).click();
      const panel = main.getByRole('tabpanel', exact(name));
      await panel.waitFor();
      return panel;
    }
    async function createForm(name, label) {
      const panel = await tab(name);
      const link = panel.getByRole('link', { name: new RegExp('^' + label + '$', 'i') });
      const url = new URL(await link.getAttribute('href'), detail);
      expect(url.origin).toBe(detail.origin);
      expect(url.searchParams.get('created_for')).toBe(contact.parentType ?? 'contact');
      expect(url.searchParams.get('id')).toBe(detail.pathname.split('/').filter(Boolean).at(-1));
      await link.click();
      try {
        await page.waitForURL((u) => u.pathname.endsWith(url.pathname), { timeout: 5000 });
      } catch (err) {
        if (err.name !== 'TimeoutError' || new URL(page.url()).pathname !== detail.pathname)
          throw err;
        await page.goto(url.href);
      }
      guard();
      await main.getByText(contact.name, { exact: true }).first().waitFor();
    }
    async function check(scope, values) {
      await expect
        .poll(
          async () => {
            const text = (await scope.innerText()).replace(/\s+/g, ' ');
            return values.filter((v) => !text.includes(v));
          },
          { timeout: 12000, message: 'Missing ' + kind + ' details' },
        )
        .toEqual([]);
    }
    async function schedule(scope, i, date, time) {
      await setDate(page, scope, i, date);
      await page.locator('[role=gridcell][data-day]:visible').first().waitFor({ state: 'hidden' });
      await scope
        .getByRole('button', exact(display(date)))
        .nth(0)
        .locator('xpath=following::button[1]')
        .click();
      await page.getByRole('option', exact(time)).click();
    }

    async function rowFor(name, key) {
      const panel = await tab(name);
      const row = panel.locator('tbody tr').filter({ has: page.getByText(key, { exact: true }) });
      await expect(row).toHaveCount(1, { timeout: 14000 });
      return row;
    }
    async function action(row, label) {
      guard();
      await row.getByRole('button', exact('Open menu')).click();
      await page.getByRole('menuitem', exact(label)).click();
    }

    async function visit() {
      let url;
      for (const edit of [false, true]) {
        const suffix = (edit ? 'B' : 'A') + id;
        const purpose = 'QA visit ' + suffix;
        const location = edit ? '202 QA Avenue' : '101 QA Road';
        const description = 'Inspection ' + suffix;
        const dates = edit ? [day(5), day(6)] : [day(2), day(3)];
        const times = edit ? ['01:00 PM', '03:45 PM'] : ['10:00 AM', '11:30 AM'];
        if (!edit) {
          await createForm('Visits', 'Schedule visit');
          await main.getByPlaceholder('Select user').click();
          await page.getByRole('option', exact(associate)).click();
          await page.keyboard.press('Escape');
        }
        const field = main.getByPlaceholder('Enter visit purpose');
        await field.fill(purpose);
        await main.getByPlaceholder('Enter visit location').fill(location);
        await main.getByPlaceholder('Enter description').fill(description);
        for (let i = 0; i < 2; i++) await schedule(main, i, dates[i], times[i]);
        guard();
        await main.getByRole('button', exact(edit ? 'Update changes' : 'Schedule Visit')).click();
        await field.waitFor({ state: 'hidden' });
        const row = await rowFor('Visits', purpose);
        await check(row, [contact.name, associate, description, location, ...dates.map(display)]);
        await row.getByText(purpose, { exact: true }).click();
        await main.getByText('View Visit', { exact: true }).waitFor();
        guard();
        if (edit) expect(page.url()).toBe(url);
        url = page.url();
        await check(main, [purpose, contact.name, associate, description, location]);
        await main.locator('button.border-brand').click();
        await expect(field).toHaveValue(purpose);
        for (const time of times) await main.getByText(time, { exact: true }).first().waitFor();
      }
    }

    async function comments() {
      let panel = await tab('Comments');
      const first = 'QA note A' + id,
        next = 'QA note B' + id;
      await panel.getByPlaceholder('Add comment').fill(first);
      await panel.getByRole('button', exact('Add comment')).click();
      await panel.getByText(first, { exact: true }).waitFor();
      panel = await tab('Comments');
      await panel
        .getByText(first, { exact: true })
        .locator('xpath=ancestor::*[.//button[contains(@class,"text-brand ")]][1]')
        .locator('button.text-brand')
        .click();
      const input = panel.getByPlaceholder('Add comment');
      await expect(input).toHaveValue(first);
      await input.fill(next);
      guard();
      await panel.getByRole('button', exact('Update changes')).click();
      await panel.getByText(next, { exact: true }).waitFor();
      panel = await tab('Comments');
      await panel.getByText(next, { exact: true }).waitFor();
      await expect(panel.getByText(first, { exact: true })).toHaveCount(0);
    }

    async function followUp() {
      const notes = 'QA follow A' + id;
      let panel = await tab('Follow up');
      await panel.getByRole('button', exact('New follow up')).click();
      const dialog = page.getByRole('dialog');
      await dialog.getByText(contact.name, { exact: true }).first().waitFor();
      if (contact.assetName) await expect(dialog).toContainText(contact.assetName);
      const email = dialog.getByRole('checkbox', exact('Email'));
      if (await email.isChecked()) await email.click();
      await expect(email).not.toBeChecked();
      await schedule(dialog, 0, day(4), '10:00 AM');
      await dialog.getByPlaceholder('Enter notes').fill(notes);
      guard();
      await dialog.getByRole('button', exact('Create')).click();
      await dialog.waitFor({ state: 'hidden' });
      for (const edited of [false, true]) {
        panel = await tab('Follow up');
        const card = panel
          .getByText(notes, { exact: true })
          .locator('xpath=ancestor::*[.//button[.//*[contains(@class,"lucide-repeat")]]][1]');
        await check(card, [
          contact.name,
          notes,
          display(day(edited ? 6 : 4)),
          edited ? '03:00 PM' : '10:00 AM',
          'In-app',
        ]);
        if (!edited) {
          await card.locator('button:has(.lucide-repeat)').click();
          await dialog.getByText(contact.name, { exact: true }).first().waitFor();
          await schedule(dialog, 0, day(6), '03:00 PM');
          guard();
          await dialog.getByRole('button', exact('Update')).click();
          await dialog.waitFor({ state: 'hidden' });
        }
      }
    }

    async function billing(invoice, edit) {
      const type = invoice ? 'invoice' : 'estimate';
      const ref = (invoice ? 'I' : 'E') + (edit ? 'B' : 'A') + id;
      await main.getByText(contact.name, { exact: true }).first().waitFor();
      const numberField = main.getByPlaceholder('Enter ' + type + ' no');
      await expect(numberField).toHaveValue(/\S/);
      const number = await numberField.inputValue();
      expect(number).toBeTruthy();
      console.log(type, number);
      await main.getByPlaceholder('Enter title').fill('QA ' + ref);
      await main.getByPlaceholder('Enter reference#').fill(ref);
      await setDate(page, main, invoice ? 1 : 0, day(edit ? 24 : 14));
      await main.getByRole('combobox', exact('Priority')).click();
      await page.getByRole('option', exact(edit ? 'Hot' : 'Warm')).click();
      const item = main.getByPlaceholder('Search and select item');
      await item.fill('Inspection ' + ref);
      await item.blur();
      const fields = main.getByRole('spinbutton');
      await fields.nth(0).fill(edit ? '3' : '2');
      await fields.nth(1).fill('100');
      await fields.nth(2).fill('10');
      const editors = main.locator('[contenteditable=true]');
      for (const [i, label] of ['Service', 'Notes', 'Terms'].entries()) {
        await editors.nth(i).fill(label + ' ' + ref);
      }
      await save();
      return number;
    }

    async function verifyDocument(invoice, number, ref, edit) {
      const list = invoice ? 'Invoices' : 'Estimates';
      const row = await rowFor(list, number);
      await check(row, [
        contact.name,
        number,
        ref,
        'QA ' + ref,
        associate,
        edit ? 'Hot' : 'Warm',
        display(day(edit ? 24 : 14)),
        edit ? '270' : '180',
      ]);
      await row.getByText(number, { exact: true }).click();
      await main.getByText(invoice ? 'View Invoice' : 'View Estimate', { exact: true }).waitFor();
      guard();
      await check(main, [number]);
      const url = page.url();
      await action(await rowFor(list, number), 'Edit');
      await verifyFields(invoice, number, ref, edit);
      return url;
    }

    async function verifyFields(invoice, number, ref, edit) {
      const type = invoice ? 'invoice' : 'estimate';
      await main.getByText(contact.name, { exact: true }).first().waitFor();
      guard();
      await expect(main.getByPlaceholder('Enter ' + type + ' no')).toHaveValue(number);
      await expect(main.getByPlaceholder('Enter title')).toHaveValue('QA ' + ref);
      await expect(main.getByPlaceholder('Enter reference#')).toHaveValue(ref);
      await expect(main.getByPlaceholder('Search and select item')).toHaveValue(
        'Inspection ' + ref,
      );
      const fields = main.getByRole('spinbutton');
      for (const [i, n] of [edit ? 3 : 2, 100, 10, edit ? 270 : 180].entries()) {
        await expect.poll(async () => Number(await fields.nth(i).inputValue())).toBe(n);
      }
      for (const [i, label] of ['Service', 'Notes', 'Terms'].entries()) {
        await expect(main.locator('[contenteditable=true]').nth(i)).toHaveText(label + ' ' + ref);
      }
    }

    async function cloneEstimate(number, ref) {
      await action(await rowFor('Estimates', number), 'Clone');
      const field = main.getByPlaceholder('Enter estimate no');
      await expect(field).toHaveValue(/\S/, { timeout: 15000 });
      const copy = await field.inputValue();
      expect(copy).not.toBe(number);
      await verifyFields(false, copy, ref, true);
      await save();
      console.log('Cloned', number, copy);
      await verifyDocument(false, copy, ref, true);
      await rowFor('Estimates', number);
    }
    async function save() {
      guard();
      await main.getByRole('button', exact('Save')).click();
      await main.getByPlaceholder('Enter title').waitFor({ state: 'hidden', timeout: 30000 });
    }

    async function convert(number, ref) {
      const source = await rowFor('Estimates', number);
      await check(source, [contact.name, ref]);
      guard();
      await source.getByText('Open', { exact: true }).click();
      await page.getByRole('option', exact('Accepted')).click();
      await source.getByText('Accepted', { exact: true }).waitFor();
      await action(source, 'Convert to invoice');
      const field = main.getByPlaceholder('Enter invoice no');
      await expect(field).toHaveValue(/\S/, { timeout: 15000 });
      const invoiceNo = await field.inputValue();
      expect(invoiceNo).not.toBe(number);
      // The conversion form starts with a blank due date and terms.
      await setDate(page, main, 1, day(24));
      await main
        .locator('[contenteditable=true]')
        .nth(2)
        .fill('Terms ' + ref);
      await verifyFields(true, invoiceNo, ref, true);
      await main.getByRole('button', exact('Create Invoice')).click();
      await field.waitFor({ state: 'hidden', timeout: 30000 });
      console.log('Converted', number, invoiceNo);
      await verifyDocument(true, invoiceNo, ref, true);
      const original = await rowFor('Estimates', number);
      await check(original, [ref, 'Invoiced']);
    }

    async function documents(documentType) {
      const invoice = documentType === 'Invoice';
      const prefix = invoice ? 'I' : 'E';
      await createForm(
        invoice ? 'Invoices' : 'Estimates',
        invoice ? 'New invoice' : 'New estimate',
      );
      const number = await billing(invoice, false);
      const original = await verifyDocument(invoice, number, prefix + 'A' + id, false);
      expect(await billing(invoice, true)).toBe(number);
      const ref = prefix + 'B' + id;
      expect(await verifyDocument(invoice, number, ref, true)).toBe(original);
      if (!invoice) {
        await cloneEstimate(number, ref);
        await convert(number, ref);
      }
    }

    switch (kind) {
      case 'Visit':
        await visit();
        break;
      case 'Comments':
        await comments();
        break;
      case 'Follow-up':
        await followUp();
        break;
      case 'Estimate':
        await documents('Estimate');
        break;
      case 'Invoice':
        await documents('Invoice');
        break;
      default:
        throw new Error('Unknown activity: ' + kind);
    }
    console.log('PASS', kind, contact.name);
  }

  return { createAndEdit };
}

module.exports = { ActivityPage };
