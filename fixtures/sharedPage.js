const { test } = require('./baseFixture');
const { env } = require('../utils/environment');

// Serial tests keep the same page, so Playwright's per-test video fixture cannot own it.
function sharedPage(setup) {
  let page;
  test.beforeEach(async ({ browser, storageState }, info) => {
    if (page) return;
    page = await browser.newPage({ storageState, recordVideo: { dir: info.outputPath('recording') } });
    await page.goto(env.FIELDY_URL, { waitUntil: 'domcontentloaded' });
    await page.getByRole('heading', { name: 'Dashboard', exact: true }).first().waitFor();
    await setup(page);
  });

  async function finish(info) {
    if (!page) return;
    const current = page;
    page = undefined;
    const video = current.video();
    if (info && !current.isClosed()) {
      try {
        const body = await current.screenshot({
          timeout: 5000,
          mask: [current.locator('input[type=password]')],
        });
        await info.attach('Failure screenshot', { body, contentType: 'image/png' });
      } catch (error) {
        console.warn('Screenshot unavailable', error.name);
      }
    }
    await current.context().close();
    if (!video) return;
    if (info)
      await info.attach('Session video', { path: await video.path(), contentType: 'video/webm' });
    await video.delete();
  }

  test.afterEach(async ({}, info) => {
    if (info.status === 'failed' || info.status === 'timedOut') await finish(info);
  });
  test.afterAll(async () => {
    await finish();
  });
}

module.exports = { sharedPage };
