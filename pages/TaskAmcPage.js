const { expect } = require('@playwright/test');
const { exact } = require('../utils/fieldy');
const { setAssetDate: setDate, uploadFile, UploadFailed } = require('./formControls');
function dateAfter(today, days) {
  const date = new Date(today);
  date.setDate(date.getDate() + days);
  return [date.getFullYear(), date.getMonth() + 1, date.getDate()]
    .map((n) => String(n).padStart(2, '0'))
    .join('-');
}

function TaskAmcPage(page) {
  async function createAndEdit(contact, associate, kind) {
    const detail = new URL(page.url());
    const main = page.locator('main');
    const task = kind === 'Task';
    const tab = kind + 's';
    const panel = main.getByRole('tabpanel', exact(tab));
    const today = new Date();
    const guard = () => expect(new URL(page.url()).origin).toBe(detail.origin);

    function data(edit) {
      const ref = (edit ? 'B' : 'A') + contact.id.slice(0, 10);
      return {
        title: 'QA ' + kind + ' ' + ref,
        description: (edit ? 'Revised inspection ' : 'Routine inspection ') + ref,
        file: kind[0] + ref.slice(0, 8) + '.txt',
        dates: [
          dateAfter(today, edit ? 5 : 2),
          dateAfter(today, task ? (edit ? 6 : 3) : edit ? 65 : 32),
        ],
        location: edit ? '202 QA Avenue' : '101 QA Road',
        times: edit ? ['01:00 PM', '03:45 PM'] : ['10:00 AM', '11:30 AM'],
        priority: edit ? 'High' : 'Medium',
        status: edit ? 'In Progress' : 'Yet to Start',
        value: edit ? '2400' : '1200',
        visits: edit ? '4' : '2',
      };
    }
    const first = data(false);
    const next = data(true);

    async function openTab() {
      guard();
      await main.getByText(contact.email, { exact: true }).first().waitFor();
      await main.getByRole('tab', exact(tab)).click();
      await panel.getByRole('table').first().waitFor();
    }

    async function choose(id, value) {
      const field = main.locator('#' + id);
      await field.click();
      await page.getByRole('option', exact(value)).click();
      await expect(field).toHaveText(value);
    }

    async function fill(record, editing) {
      const formUrl = page.url();
      for (let attempt = 1; attempt <= 3; attempt++) {
        try {
          return await fillAndSave(record, editing);
        } catch (error) {
          // Only an explicit pre-submit transfer failure can restart the unsaved form.
          if (!(error instanceof UploadFailed) || attempt === 3 || page.url() !== formUrl)
            throw error;
          console.warn(error.message, 'Retrying the unsaved form.');
          await page.reload();
          await main.locator('#title').waitFor();
        }
      }
    }

    async function fillAndSave(record, editing) {
      guard();
      await main.getByText(contact.name, { exact: true }).first().waitFor();
      const title = main.locator('#title');
      if (editing) await expect(title).toHaveValue(first.title);
      await title.fill(record.title);
      await main.locator('#description').fill(record.description);
      if (task) {
        await main.getByPlaceholder('Enter task location').fill(record.location);
        await choose('task_priority_id', record.priority);
        await choose('task_status_id', record.status);
        if (!editing) {
          await expect(main.getByPlaceholder('Select task owner')).toHaveValue(associate);
          await main.getByPlaceholder('Select assign to').click();
          await page.getByRole('option').filter({ hasText: associate }).click();
          await page.keyboard.press('Escape');
        }
      } else {
        if (!editing) await choose('amc_type', 'Service');
        await main.locator('#value').fill(record.value);
        await main.locator('#no_of_visit').fill(record.visits);
      }
      for (let i = 0; i < 2; i++) {
        await setDate(page, main, i, record.dates[i]);
        await page
          .locator('[role=gridcell][data-day]:visible')
          .first()
          .waitFor({ state: 'hidden' });
        if (task) {
          await main
            .getByRole('button', { name: /^\d{2}-\d{2}-\d{4}$/ })
            .nth(i)
            .locator('xpath=following::button[1]')
            .click();
          await page.getByRole('option', exact(record.times[i])).click();
        }
      }
      await uploadFile(main.locator('input#files'), {
        name: record.file,
        mimeType: 'text/plain',
        buffer: Buffer.from(record.description),
      });
      await main.getByText(record.file, { exact: true }).waitFor();
      guard();
      await expect(title).toHaveValue(record.title);
      await main
        .getByRole('button', {
          name: editing ? /^Update changes$/i : new RegExp('^Create ' + kind + '$', 'i'),
        })
        .click();
      await title.waitFor({ state: 'hidden', timeout: 30000 });
      console.log('Saved', record.title);
    }

    async function reopen(record) {
      await page.goto(detail.href);
      await openTab();
      const row = panel.locator('tbody tr').filter({ hasText: record.title });
      await expect(row).toHaveCount(1, { timeout: 15000 });
      await row.getByText(record.title, { exact: true }).click();
      await page.waitForURL(
        (u) => u.origin === detail.origin && u.pathname.includes('/' + tab.toLowerCase() + '/'),
      );
      await page.reload();
      guard();
      await main.getByText(record.title, { exact: true }).first().waitFor();
      const [start, end] = record.dates.map((day) => day.split('-').reverse().join('-'));
      const checks = [contact.name, record.title, record.description, record.file];
      if (task) {
        checks.push(
          record.status,
          'Priority: ' + record.priority,
          'Task Owner: ' + associate,
          'Assign to: ' + associate,
          'Task Location: ' + record.location,
          'Start date: ' + start,
          'Start Time: ' + record.times[0],
          'Due date: ' + end,
          'Due Time: ' + record.times[1],
        );
      } else {
        await main.getByText('Files', { exact: true }).click();
        checks.push(
          'AMC Type: service',
          'Start date: ' + start,
          'Expiry Date: ' + end,
          'Value: \u20b9 ' + record.value,
          'No. of visits: ' + record.visits,
        );
      }
      await expect
        .poll(
          async () => {
            const text = (await main.innerText()).replace(/\s+/g, ' ');
            return checks.filter((value) => !text.includes(value));
          },
          { timeout: 12000, message: 'Missing ' + kind + ' details for ' + record.title },
        )
        .toEqual([]);
      console.log('Verified', record.title);
      return page.url();
    }

    await openTab();
    const create = panel.getByRole(task ? 'link' : 'button', { name: task ? /^New task$/i : /^New AMC$/i });
    await panel.getByText('No results found', { exact: true }).waitFor();
    await create.click();
    if (
      !(await main.locator('#title').isVisible()) &&
      new URL(page.url()).pathname === detail.pathname
    ) {
      try {
        await page.waitForURL((u) => u.pathname !== detail.pathname, { timeout: 5000 });
      } catch (error) {
        if (error.name !== 'TimeoutError' || new URL(page.url()).pathname !== detail.pathname)
          throw error;
        await create.click();
      }
    }
    await main.locator('#title').waitFor({ timeout: 15000 });
    const url = new URL(page.url());
    expect(url.searchParams.get('created_for')).toBe(contact.parentType ?? 'contact');
    expect(url.searchParams.get('id')).toBe(detail.pathname.split('/').filter(Boolean).at(-1));
    await fill(first, false);
    const original = await reopen(first);
    guard();
    await main.locator(task ? 'button.border-brand' : 'button.border-brand-300').click();
    await fill(next, true);
    expect(await reopen(next)).toBe(original);
    console.log('PASS', kind, contact.name);
  }

  return { createAndEdit };
}

module.exports = { TaskAmcPage };
