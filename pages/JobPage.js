const { expect } = require('@playwright/test');
const { exact } = require('../utils/fieldy');
const { setAssetDate: setDate, addTag } = require('./formControls');
const { jobData } = require('../test-data/contactData');

function JobPage(page) {
  async function createAndEdit(contact, associate) {
    const detail = page.url();
    const { origin, pathname } = new URL(detail);
    const id = contact.id;
    const first = jobData(id, false);
    const next = jobData(id, true);
    const main = page.locator('main');
    const jobs = main.getByRole('tabpanel', exact('Jobs'));
    const guard = () => expect(new URL(page.url()).origin).toBe(origin);

    async function openJobs() {
      guard();
      await main.getByText(contact.email, { exact: true }).first().waitFor();
      await main.getByRole('tab', exact('Jobs')).click();
      await jobs.getByPlaceholder('Search jobs').waitFor();
    }

    async function fill(data, editing) {
      guard();
      await main.getByText(contact.name, { exact: true }).first().waitFor();
      await expect(main.getByRole('radio', exact('General Service'))).toBeChecked();
      const site = main.getByPlaceholder('Select location', { exact: true });
      await expect(site).toHaveValue(/\S/);
      if (editing) await expect(site).toHaveValue(first.site);
      else data.site = await site.inputValue();
      const form = main.locator('form').filter({ has: page.locator('#title') });
      if (editing) await expect(main.locator('#title')).toHaveValue(first.title);
      await main.getByPlaceholder('Enter job location').fill(data.location);
      for (const key of ['business_unit_id', 'service_type_id', 'priority_id']) {
        const picker = main.locator('#' + key);
        if ((await picker.innerText()).trim() !== data[key]) {
          await picker.click();
          await page.getByRole('option', exact(data[key])).click();
        }
        await expect(picker).toHaveText(data[key]);
      }
      for (const key of [
        'title',
        'description',
        'estimated_hours',
        'estimated_minutes',
        'job_value',
      ]) {
        await main.locator('#' + key).fill(data[key]);
      }
      await addTag(form, data.tag, editing && first.tag);
      await main.locator('input[type=file]').setInputFiles({
        name: data.file,
        mimeType: 'text/plain',
        buffer: Buffer.from(data.description),
      });
      for (let i = 0; i < 2; i++) {
        await setDate(page, main, i, data.day);
        await main
          .getByRole('button', { name: /^\d{2}-\d{2}-\d{4}$/ })
          .nth(i)
          .locator('xpath=following::button[1]')
          .click();
        await page.getByRole('option', exact(data.times[i])).click();
      }
      if (!editing) {
        await main.locator('#assigned_technicians').click();
        await page.getByRole('option').filter({ hasText: associate }).click();
        await page.keyboard.press('Escape');
      }
      guard();
      await expect(main.locator('#title')).toHaveValue(data.title);
      const save = main.getByRole('button', {
        name: editing ? /^(Update changes|Update job|Save changes)$/i : /^Create Job$/i,
      });
      await save.click();
      await main.locator('#title').waitFor({ state: 'hidden' });
    }

    await openJobs();
    const link = jobs.getByRole('link', exact('Add job'));
    const url = new URL(await link.getAttribute('href'), detail);
    expect(url.origin).toBe(origin);
    expect(url.searchParams.get('created_for')).toBe('contact');
    expect(url.searchParams.get('id')).toBe(pathname.split('/').filter(Boolean).at(-1));
    await link.click();
    // Some Fieldy builds leave the Jobs tab open after the link click.
    try {
      await main.locator('#title').waitFor({ timeout: 5000 });
    } catch (error) {
      if (error.name !== 'TimeoutError' || new URL(page.url()).pathname !== pathname) throw error;
      await page.goto(url.href);
    }
    await fill(first, false);
    console.log('Created', first.title);
    async function reopen(data) {
      await page.goto(detail);
      await openJobs();
      const row = jobs.locator('tbody tr').filter({ hasText: data.title });
      await expect(row).toHaveCount(1);
      await row.getByText(data.title, { exact: true }).click();
      await page.waitForURL((u) => u.origin === origin && /\/jobs\/[^/]+\/?$/.test(u.pathname));
      await page.reload();
      await main.getByText(data.title, { exact: true }).first().waitFor();
      const day = data.day.split('-').reverse().join('-');
      const checks = [
        data.title,
        contact.name,
        contact.email,
        data.description,
        data.tag,
        'Priority: ' + data.priority_id,
        'Business unit: ' + data.business_unit_id,
        'Service type: ' + data.service_type_id,
        'Service Category General Service',
        'Job Location ' + data.location,
        'Assign to: ' + associate,
        'Start date & time: ' + day + ' | ' + data.times[0],
        'Due date & time: ' + day + ' | ' + data.times[1],
        'Estimated time: ' +
          data.estimated_hours.padStart(2, '0') +
          ' hrs ' +
          data.estimated_minutes +
          ' min',
        'Job value \u20b9 ' + data.job_value,
        data.file,
      ];
      await expect
        .poll(
          async () => {
            const text = (await main.innerText()).replace(/\s+/g, ' ');
            return checks.filter((value) => !text.includes(value));
          },
          { timeout: 12000 },
        )
        .toEqual([]);
      console.log('Verified job detail', data.title);
      return page.url();
    }
    const original = await reopen(first);
    guard();
    await main.locator('button.border-brand-300').click();
    await fill(next, true);
    expect(await reopen(next)).toBe(original);
    console.log('PASS - General Service job created, edited and verified for', contact.name);
  }

  return { createAndEdit };
}

module.exports = { JobPage };
