const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { parseEnv } = require('node:util');

const target = process.env.FIELDY_ENV ?? 'qa';
if (!['qa', 'production'].includes(target))
  throw new Error('Choose qa or production for FIELDY_ENV');
const production = target === 'production';
const origin = production
  ? 'https://automationcodex.getfieldy.com'
  : 'https://whitney-zamora.zaicrm.com';
const file = production ? '.env' : '.env.qa';
const env = parseEnv(readFileSync(join(__dirname, '..', file), 'utf8'));
const url = new URL(env.FIELDY_URL);
if (url.origin !== origin || url.username || url.password)
  throw new Error('Unexpected server in ' + file);

// A QA write flag must never enable production writes.
let writes;
if (production) {
  writes = process.env.FIELDY_ALLOW_PRODUCTION_WRITES === 'yes';
} else {
  const qaSetting = process.env.FIELDY_ENABLE_WRITES ?? env.FIELDY_ENABLE_WRITES;
  writes = qaSetting === 'yes';
}

module.exports = { origin, env, writes };
