const { env } = require('../utils/environment');

const { LoginPage } = require('../pages/LoginPage');
const { ContactPage } = require('../pages/ContactPage');
const { LocationAssetPage } = require('../pages/LocationAssetPage');

async function contactSession(page, progress) {
  // utils/environment.js has already checked the server address.
  const url = new URL(env.FIELDY_URL);
  if (!env.FIELDY_EMAIL?.trim() || !env.FIELDY_PASSWORD) {
    throw new Error('Missing FIELDY_EMAIL or FIELDY_PASSWORD');
  }
  page.setDefaultTimeout(30000);
  await LoginPage(page).signIn(url, env);
  const related = LocationAssetPage(page, progress);
  const contact = ContactPage(page, progress, related);
  await contact.openList();
  let associate = env.FIELDY_QA_ASSOCIATE?.trim();
  if (!associate) {
    associate = await contact.qaAssociate(env.FIELDY_EMAIL.trim());
  }
  return { contact, related, associate };
}

module.exports = { contactSession };
