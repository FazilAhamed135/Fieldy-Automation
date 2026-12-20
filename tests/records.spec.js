const { env } = require('../utils/environment');
const { test } = require('../fixtures/baseFixture');
const { RecordPage } = require('../pages/RecordPage');
const ui = require('../pages/fieldy-ui');
const { randomUUID } = require('node:crypto');

// Contact and Company follow the same steps but use different field labels.
for (const recordType of ui.modules) {
  test(recordType.label + ': create, edit, verify in list', async ({ signedInPage }) => {
    const records = RecordPage(signedInPage, recordType, env);
    const id = randomUUID().slice(0, 8);
    const originalName = 'QA ' + recordType.label + ' ' + id;
    const updatedName = originalName + ' Updated';
    const values = { ...recordType.extraFields };
    if (recordType.emailField) values[recordType.emailField] = 'qa-' + id + '@example.test';

    await test.step('Create a unique QA record', () => records.create(originalName, values));
    await test.step('Edit only the newly created record', () =>
      records.edit(originalName, updatedName));
    await test.step('Verify the edited name in the list', () => records.findRow(updatedName));
  });
}
