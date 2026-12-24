const fs = require('node:fs');
const path = require('node:path');
const { stripVTControlCharacters } = require('node:util');
const { chromium } = require('playwright');
const { describeFailure } = require('./describeFailure');

const root = path.resolve(__dirname, '..');
const escape = value => stripVTControlCharacters(String(value ?? ''))
  .replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const location = loc => loc ? path.relative(root, loc.file) + ':' + loc.line : '';
function failedStep(steps) {
  const step = steps?.find(s => s.error);
  return step ? [step.title, ...failedStep(step.steps)] : [];
}

function screenshot(a) {
  try {
    const bytes = a.body || fs.readFileSync(a.path);
    return '<figure><figcaption>' + escape(a.name) + '</figcaption><img src="data:' +
      a.contentType + ';base64,' + bytes.toString('base64') + '"></figure>';
  } catch {
    return '<p>Screenshot unavailable.</p>';
  }
}

function description(item) {
  const d = describeFailure(item);
  return '<h1>' + escape(d.title) + '</h1><b>' + escape(d.type) + '</b><p>' + escape(d.summary) +
    '</p><h2>Steps to reproduce</h2><ol>' + d.steps.map(s => '<li>' + escape(s) + '</li>').join('') +
    '</ol><p><b>Expected</b> &nbsp; ' + escape(d.expected) + '</p><p><b>Actual</b> &nbsp; ' + escape(d.actual) +
    '</p>' + (d.rows ? '<table><tr><th>Stage</th><th>Field</th><th>Expected</th><th>Actual</th></tr>' +
      d.rows.map(r => '<tr>' + r.map(v => '<td>' + escape(v) + '</td>').join('') + '</tr>').join('') +
      '</table><p>Test record &nbsp; ' + escape(d.records) + '</p>' : '');
}

async function writeReport(items, date, environment, directory = path.join(root, 'failure-reports')) {
  if (!items.length) return;
  fs.mkdirSync(directory, { recursive: true });
  const stamp = date.toISOString();
  const base = path.join(directory, 'Fieldy-' + stamp.replace(/[:.]/g, '-'));
  const html = '<!doctype html><meta charset="utf-8"><title>Fieldy failure report</title>' +
    '<style>@page{size:A4;margin:15mm}body{max-width:960px;margin:auto;font:15px/1.45 Arial;color:#183149}' +
    'article{break-before:page;margin-bottom:40px}article:first-of-type{break-before:auto}' +
    'header{border-top:5px solid #107a83;padding-top:14px;color:#12696f;font-weight:bold}' +
    'h1{font-size:22px;line-height:1.3}small{color:#52687b}pre{white-space:pre-wrap;overflow-wrap:anywhere;' +
    'background:#fff4ef;border-left:3px solid #c74924;padding:10px;font:12px/1.45 Consolas,monospace}' +
    'h2{font-size:16px}table{border-collapse:collapse;width:100%}td,th{text-align:left;padding:5px 10px;border-bottom:1px solid #dae4ec}th{background:#e4f4f4}' +
    'figure{margin:16px 0;break-inside:avoid}figcaption{font-weight:bold;margin-bottom:6px}' +
    'img{width:100%;max-height:170mm;object-fit:contain}p,h1{overflow-wrap:anywhere}</style>' +
    items.map((item,i) => '<article><header>FIELDY &nbsp; / &nbsp; FAILURE ' + (i+1) + ' OF ' +
      items.length + ' &nbsp; / &nbsp; ' + escape(environment) + '</header>' + description(item) +
      '<p><small>' + escape(item.title) + '<br>' + escape(stamp + ' · ' + item.status + ' · ' + item.source) + '</small></p>' +
      (item.images.length ? item.images.map(screenshot).join('') : '<p>No screenshot was available.</p>') +
      '<details><summary>Technical error details</summary>' +
      (item.step ? '<p><b>Failed step</b> &nbsp; ' + escape(item.step) + '</p>' : '') +
      item.errors.map(e => '<pre>' + escape(e) + '</pre>').join('') +
      '</details></article>').join('');
  fs.writeFileSync(base + '.html', html);
  let browser;
  try {
    browser = await chromium.launch({ channel: process.env.FIELDY_BROWSER === 'chrome' ? 'chrome' : undefined });
    const page = await browser.newPage();
    await page.setContent(html);
    await page.pdf({ path: base + '.pdf', printBackground: true, preferCSSPageSize: true });
    console.log('Fieldy failure report', base + '.pdf');
  } catch (error) {
    console.warn('PDF unavailable, open', base + '.html', error.name);
  } finally {
    await browser?.close();
  }
}

class FailureReport {
  failures = new Map();
  errors = [];

  onBegin() {
    this.started = new Date();
  }

  onTestEnd(test, result) {
    if (result.status === test.expectedStatus) {
      this.failures.delete(test.id);
      return;
    }
    if (result.status === 'skipped') return;
    const images = result.attachments.filter(a => /^image\/(png|jpeg)$/.test(a.contentType));
    const evidence = images.filter(a => a.name.startsWith('Company list '));
    this.failures.set(test.id, {
      title: test.titlePath().filter(Boolean).join(' › '),
      status: result.status, source: location(test.location),
      step: failedStep(result.steps).join(' › '),
      errors: result.errors.map(e => [e.message || e.value, location(e.location)].filter(Boolean).join('\n')),
      images: evidence.length ? evidence : images,
    });
  }

  onError(error) {
    this.errors.push({ title: 'Run error', status: 'failed', source: location(error.location),
      errors: [error.message || error.value], images: [] });
  }

  async onEnd() {
    const login = process.env.FIELDY_LOGIN_SCREENSHOT;
    if (login && this.errors.length) {
      this.errors[0].images.push({ name: 'Login', path: login, contentType: 'image/png' });
    }
    await writeReport([...this.errors, ...this.failures.values()], this.started || new Date(),
      process.env.FIELDY_ENV || 'qa');
  }
}
module.exports = FailureReport;

// Rebuild a report from Playwright's last saved failure contexts without running tests.
if (require.main === module) {
  const results = path.join(root, 'test-results');
  const items = [];
  for (const dir of fs.readdirSync(results)) {
    const folder = path.join(results, dir);
    const file = path.join(folder, 'error-context.md');
    if (!fs.existsSync(file)) continue;
    const md = fs.readFileSync(file, 'utf8');
    const errors = md.split('# Error details')[1]?.split(/^# /m)[0] || '';
    items.push({
      title: md.match(/^- Name: (.+)/m)?.[1] || dir,
      source: md.match(/^- Location: (.+)/m)?.[1] || folder,
      status: 'failed', errors: [errors.replace(/^\x60{3}.*$/gm, '').trim()],
      images: fs.readdirSync(folder).filter(f => /^test-failed-\d+\.png$/.test(f))
        .map(f => ({ name: 'Browser at test failure', path: path.join(folder, f), contentType: 'image/png' })),
    });
  }
  if (!items.length) console.log('No saved failure contexts found.');
  else writeReport(items, new Date(), 'Saved results');
}
