const { env, writes } = require('../utils/environment');

delete process.env.DEBUG;
delete process.env.PWDEBUG;
const { test } = require('@playwright/test');
const { origin } = require('../utils/fieldy');
const { ContactsSmokePage } = require('../pages/ContactsSmokePage');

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
    await contacts.open(url, env);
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
