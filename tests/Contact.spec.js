const { sharedPage } = require('../fixtures/sharedPage');
const { env, writes } = require('../utils/environment');
delete process.env.DEBUG;
delete process.env.PWDEBUG;
const { test } = require('../fixtures/baseFixture');
const { RecordPage } = require('../pages/RecordPage');
const ui = require('../pages/fieldy-ui');
const { randomUUID } = require('node:crypto');
const { contactSession } = require('../fixtures/contactSession');
const { dataForRun } = require('../test-data/contactData');
const { isSelected } = require('../utils/modules');
const { JobPage } = require('../pages/JobPage');
const { TaskAmcPage } = require('../pages/TaskAmcPage');
const { ActivityPage } = require('../pages/ActivityPage');

const { origin } = require('../utils/fieldy');
const { ContactsSmokePage } = require('../pages/ContactsSmokePage');

const smokeMode = process.env.FIELDY_SMOKE_MODE || 'all';
const includeFlows = smokeMode === 'all';

test.describe('Contact smoke', () => {
  test('Verify Contacts workspace and profile', async ({ page }) => {
    test.setTimeout(180000);
    const shouldEditContact = process.env.FIELDY_SMOKE_MODE === 'create-edit';
    const progress = { stage: 'loading local configuration' };
    // Keep configuration errors visible. Browser errors may include form values.

    const url = new URL(env.FIELDY_URL || '/en', origin);
    if (url.origin !== origin) throw new Error('Unexpected server');
    if (!env.FIELDY_EMAIL?.trim() || !env.FIELDY_PASSWORD) throw new Error('Missing login details');
    if (shouldEditContact && !writes) throw new Error('Writes are disabled');
    if (shouldEditContact && !env.FIELDY_QA_TENANT?.trim())
      throw new Error('Missing FIELDY_QA_TENANT');
    try {
      const contacts = ContactsSmokePage(page, progress, shouldEditContact);
      await contacts.open(env);
      if (shouldEditContact) await contacts.createAndEdit(env);
      console.log(
        shouldEditContact
          ? 'PASS - Contact created and renamed.'
          : 'PASS - Contacts opened and profile email matched.',
      );
    } catch {
      throw new Error('FAIL - ' + progress.stage);
    }
  });
});

test.describe('Fieldy contact', () => {
  if (!includeFlows) return;
  // Each step needs the contact from the previous step.
  test.describe.configure({ mode: 'serial', retries: 0, timeout: 180000 });
  test.skip(!writes, 'Writes disabled');

  const { initial, changed } = dataForRun();
  const progress = { stage: 'checking login settings' };
  let page;
  let contactPage;
  let locationAssetPage;
  let associate;
  let contactUrl;

  // Open the contact list using the run's authenticated session.
  sharedPage(async (browserPage) => {
    page = browserPage;
    const session = await contactSession(page, progress);
    contactPage = session.contact;
    locationAssetPage = session.related;
    associate = session.associate;
    console.log(initial.name);
  });

  test.afterEach(async ({}, result) => {
    if (result.status === 'failed' || result.status === 'timedOut') {
      console.error('Failed during', progress.stage);
    }
  });

  test('01 Fill contact and attach document', async () => {
    await contactPage.fillContactForm(initial, associate);
  });

  test('02 Add location', async () => {
    await locationAssetPage.addLocation(initial);
  });

  test('03 Add asset', async () => {
    await locationAssetPage.addAsset(initial);
  });

  test('04 Save contact and verify contact, location and asset', async () => {
    await contactPage.saveContact(initial);
    contactUrl = await contactPage.openCreated(initial);
    await contactPage.verify(initial, associate, 'After creation');
  });

  test('05 Edit contact, location and asset and verify persisted changes', async () => {
    await contactPage.edit(contactUrl, initial, changed);
    await contactPage.verify(changed, associate, 'After reopening');
    await contactPage.verifySavedForm(contactUrl, changed);
  });

  // Each remaining test starts on the same updated contact.
  async function openUpdatedContact(moduleName) {
    progress.stage = moduleName + ' for ' + changed.name;
    await contactPage.openDetail(contactUrl, changed.email);
  }

  if (isSelected('Job')) {
    test('06 Job', async () => {
      await openUpdatedContact('Job');
      const jobPage = JobPage(page);
      await jobPage.createAndEdit(changed, associate);
    });
  }

  if (isSelected('AMC')) {
    test('07 AMC', async () => {
      await openUpdatedContact('AMC');
      const taskAmcPage = TaskAmcPage(page);
      await taskAmcPage.createAndEdit(changed, associate, 'AMC');
    });
  }

  if (isSelected('Task')) {
    test('08 Task', async () => {
      await openUpdatedContact('Task');
      const taskAmcPage = TaskAmcPage(page);
      await taskAmcPage.createAndEdit(changed, associate, 'Task');
    });
  }

  if (isSelected('Visit')) {
    test('09 Visit', async () => {
      await openUpdatedContact('Visit');
      const activityPage = ActivityPage(page);
      await activityPage.createAndEdit(changed, associate, 'Visit');
    });
  }

  if (isSelected('Estimate')) {
    test('10 Estimate, clone and convert to invoice', async () => {
      await openUpdatedContact('Estimate');
      const activityPage = ActivityPage(page);
      await activityPage.createAndEdit(changed, associate, 'Estimate');
    });
  }

  if (isSelected('Invoice')) {
    test('11 Invoice', async () => {
      await openUpdatedContact('Invoice');
      const activityPage = ActivityPage(page);
      await activityPage.createAndEdit(changed, associate, 'Invoice');
    });
  }

  if (isSelected('Comments')) {
    test('12 Comments', async () => {
      await openUpdatedContact('Comments');
      const activityPage = ActivityPage(page);
      await activityPage.createAndEdit(changed, associate, 'Comments');
    });
  }

  if (isSelected('Follow-up')) {
    test('13 Follow-up', async () => {
      await openUpdatedContact('Follow-up');
      const activityPage = ActivityPage(page);
      await activityPage.createAndEdit(changed, associate, 'Follow-up');
    });
  }
});

test.describe('Contact list (QA only)', () => {
  if (!includeFlows || (process.env.FIELDY_ENV ?? 'qa') !== 'qa') return;
  test('Contact: create, edit, verify in list', async ({ signedInPage }) => {
    const recordType = ui.modules.find(module => module.label === 'Contact');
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
});
