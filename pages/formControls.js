const { expect } = require('@playwright/test');
const dayText = (iso) => iso.split('-').reverse().join('-');

async function setAssetDate(page, dialog, index, iso) {
  const trigger = dialog
    .getByRole('button', { name: /^(?:dd-mm-yyyy|\d{2}[-/]\d{2}[-/]\d{4})$/i })
    .nth(index);
  const calendar = page.locator('[role=gridcell][data-day]:visible');
  const month = iso.slice(0, 7);
  const short = { timeout: 3000 };
  // A form refresh may close the date picker mid-selection. Resume from the visible month.
  await expect(async () => {
    // The portaled calendar can hide the parent dialog from role locators.
    // While it is open, interact only with the calendar, even on a retry.
    if (!(await calendar.first().isVisible())) {
      if ((await trigger.innerText(short)).trim() === dayText(iso)) return;
      await trigger.click(short);
    }
    const middle = calendar.nth(14);
    for (let attempt = 0; attempt < 4; attempt++) {
      const current = (await middle.getAttribute('data-day', short)).slice(0, 7);
      if (current === month) break;
      const direction = current < month ? 'Next' : 'Previous';
      await page.locator('button[aria-label="Go to the ' + direction + ' Month"]:visible').click(short);
      await expect(middle).not.toHaveAttribute('data-day', new RegExp('^' + current), short);
    }
    const day = page.locator('[role=gridcell][data-day="' + iso + '"]:visible button');
    await expect(day).toBeEnabled(short);
    await day.click(short);
    // Selecting a day unmounts its calendar. Reading the old cell can wait
    // for the full page timeout, and Escape can close the enclosing dialog.
    await calendar.first().waitFor({ state: 'hidden', ...short });
    await expect(trigger).toHaveText(dayText(iso), short);
  }).toPass({ timeout: 25000 });
}

async function addTag(form, tag, existingTag) {
  // Fieldy clears the placeholder when the first tag is present.
  const tags = existingTag
    ? form.getByText(existingTag, { exact: true }).locator('xpath=ancestor::*[input][1]/input')
    : form.getByPlaceholder('Type and press enter to add tags');
  await tags.fill(tag);
  // Prevent implicit Enter submission while adding the tag.
  await form.evaluate((f) => {
    window.blockContactSubmit = (e) => {
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    f.addEventListener('submit', window.blockContactSubmit, true);
  });
  await tags.press('Enter');
  await form.getByText(tag, { exact: true }).waitFor();
  await form.evaluate((f) => f.removeEventListener('submit', window.blockContactSubmit, true));
}

// Fieldy displays the file name while the multipart transfer is still pending.
class UploadFailed extends Error {}

async function uploadFile(input, file) {
  const page = input.page();
  const failed = page.getByText('Upload failed', { exact: true }).first();
  const [result] = await Promise.all([
    Promise.race([
      page.waitForResponse(response => {
        const request = response.request();
        return request.method() === 'POST' &&
          request.headers()['content-type']?.startsWith('multipart/form-data') &&
          new URL(response.url()).pathname.endsWith('/cdn.getfieldy.com');
      }, { timeout: 45000 }),
      failed.waitFor({ timeout: 46000 }).then(() => null),
    ]),
    input.setInputFiles(file),
  ]);
  if (!result || !result.ok() || await result.finished())
    throw new UploadFailed('Fieldy could not upload ' + file.name);
}

async function selectTime(dateButton, time) {
  const page = dateButton.page();
  const trigger = dateButton.locator('xpath=following::button[1]');
  const option = page.getByRole('option', { name: time, exact: true });
  await page.locator('[role=gridcell][data-day]:visible').first().waitFor({ state: 'hidden' });
  await expect(async () => {
    if ((await trigger.innerText({ timeout: 3000 })).trim() !== time) {
      if (!(await option.isVisible())) await trigger.click({ timeout: 3000 });
      await option.click({ timeout: 3000 });
    }
    await expect(trigger).toContainText(time, { timeout: 2000 });
  }).toPass({ timeout: 20000 });
}

module.exports = { dayText, setAssetDate, addTag, uploadFile, UploadFailed, selectTime };
