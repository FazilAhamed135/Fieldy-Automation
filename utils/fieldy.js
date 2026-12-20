const { origin } = require('./environment');
const exact = (name) => ({ name, exact: true });
function onQA(page) {
  if (new URL(page.url()).origin !== origin) throw new Error();
}
const formFor = (page) => page.locator('main form').filter({ has: page.locator('input#name') });
module.exports = { origin, exact, onQA, formFor };
