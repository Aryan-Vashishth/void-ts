/**
 * Wrapper for `playwright codegen` that reads BASE_URL from env/.env.<TEST_ENV>.
 *
 * npm scripts don't load .env, and shell variable expansion differs between
 * bash, zsh, and Windows. Doing it in Node keeps the behaviour identical
 * everywhere.
 *
 *   npm run codegen
 *   npm run auth:adhoc
 *   npm run codegen -- --load-storage=admin
 */
import { spawnSync } from 'node:child_process';
import * as path from 'node:path';
import { info, warn, error } from '@void.01/advanced-logger';
import { TEST_ENV, TEST_ENV_SOURCE, TEST_ENV_CONFLICT, loadEnv } from './env.cjs';

// Single-shot CLI invocation, not a Playwright worker, so no worker guard is needed.
const sourceText =
  TEST_ENV_SOURCE === 'shell' ? 'from shell' : TEST_ENV_SOURCE === 'file' ? 'from env/settings.env' : 'default';
info.log(`[env] TEST_ENV=${TEST_ENV} (${sourceText})`);
if (TEST_ENV_CONFLICT) {
  warn.log(
    `[env] shell TEST_ENV=${TEST_ENV} is overriding env/settings.env (${TEST_ENV_CONFLICT}). ` +
      `Using ${TEST_ENV}.`
  );
}

loadEnv();

const url = process.env.BASE_URL;

if (!url) {
  error.log(`BASE_URL is not set in env/.env.${TEST_ENV}. Copy env/env.${TEST_ENV}.example there and fill it in.`);
  process.exit(1);
}

// `--save-storage=<slot>` / `--load-storage=<slot>`: a bare slot name (no path separator)
// resolves to playwright/.auth/<TEST_ENV>/<slot>.json. A value that already looks like a
// path is used verbatim: an escape hatch for anyone passing a full path explicitly.
function resolveStorageArg(arg) {
  const match = arg.match(/^--(save-storage|load-storage)=(.+)$/);
  if (!match) return arg;
  const [, flag, value] = match;
  const isSlotName = !value.includes('/') && !value.includes('\\');
  const resolved = isSlotName ? path.posix.join('playwright', '.auth', TEST_ENV, `${value}.json`) : value;
  return `--${flag}=${resolved}`;
}

const extraArgs = process.argv.slice(2).map(resolveStorageArg);
const result = spawnSync('npx', ['playwright', 'codegen', ...extraArgs, url], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

process.exit(result.status ?? 1);
