const { spawnSync } = require('node:child_process');
const { join } = require('node:path');

const root = join(__dirname, '..');
const readOnly = process.argv.includes('--read-only');
const args = process.argv.slice(2).filter(arg => arg !== '--read-only');
const runner = join(root, 'node_modules', '@playwright', 'test', 'cli.js');
console.log(readOnly ? 'Fieldy production sign-in and read checks' :
  'Fieldy production workflows (creates and edits records)');
const result = spawnSync(process.execPath, [runner, 'test', '--headed', '--workers=1', ...args], {
  cwd: root,
  stdio: 'inherit',
  env: {
    ...process.env,
    FIELDY_ENV: 'production',
    FIELDY_SMOKE_MODE: readOnly ? 'read' : 'all',
    FIELDY_ALLOW_PRODUCTION_WRITES: readOnly ? 'no' : 'yes',
    FIELDY_MODULES: '',
  },
});
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
