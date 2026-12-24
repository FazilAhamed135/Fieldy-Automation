const { env } = require('../utils/environment');

const { ContactPage } = require('../pages/ContactPage');
const { LocationAssetPage } = require('../pages/LocationAssetPage');

async function contactSession(page, progress) {
  page.setDefaultTimeout(30000);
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
