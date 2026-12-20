const { expect } = require('@playwright/test');
const dayText = (iso) => iso.split('-').reverse().join('-');

async function setAssetDate(page, dialog, index, iso) {
  const trigger = dialog
    .getByRole('button', { name: /^(?:dd-mm-yyyy|\d{2}[-/]\d{2}[-/]\d{4})$/i })
    .nth(index);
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

module.exports = { dayText, setAssetDate, addTag };
