/**
 * Wrapper for `playwright codegen` that reads BASE_URL from the current app's env/.env.<TEST_ENV>
 * (its npm script runs in apps/<app>/).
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
import { AppContext } from '../core/app/AppContext.cjs';
import { Environment } from '../core/app/environment.cjs';

const app = AppContext.current();
const environment = Environment.current();
const TEST_ENV = environment.testEnv;

// Single-shot CLI invocation, not a Playwright worker, so no worker guard is needed.
info.log(`[app] ${app.name}`);
info.log(`[env] TEST_ENV=${TEST_ENV} (${environment.sourceLabel()})`);
if (environment.conflict) warn.log(`[env] shell TEST_ENV=${TEST_ENV} overrides settings.env (${environment.conflict}).`);

environment.load();

const url = process.env.BASE_URL;

if (!url) {
  error.log(`BASE_URL is not set in ${app.display(environment.envFile)}. Copy ${app.display(environment.exampleFile)} there and fill it in.`);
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
  const resolved = isSlotName ? path.join(app.authDir(TEST_ENV), `${value}.json`) : value;
  return `--${flag}=${resolved}`;
}

const extraArgs = process.argv.slice(2).map(resolveStorageArg);
const result = spawnSync('npx', ['playwright', 'codegen', ...extraArgs, url], {
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

process.exit(result.status ?? 1);
