/**
 * `npm run new-app -- <name>` (from the repository root): creates apps/<name>/ from
 * templates/app/ and links it into the workspace (npm install). Then prints what to fill in.
 */
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { error, info } from '@void.01/advanced-logger';
import { AppContext } from '../core/app/AppContext.cjs';
import { AppScaffolder } from '../utils/scaffold/AppScaffolder';

function main(): void {
  const name = process.argv[2];
  if (!name) throw new Error('usage: npm run new-app -- <name>   (kebab-case, e.g. order-portal)');
  const repoRoot = AppContext.repoRoot(process.cwd());
  const scaffolder = new AppScaffolder(path.join(repoRoot, 'templates', 'app'), path.join(repoRoot, 'apps'));

  const target = scaffolder.create(name);
  info.success(`[new-app] created apps/${name}`);

  info.log('[new-app] linking the workspace (npm install)');
  const install = spawnSync('npm', ['install', '--ignore-scripts', '--no-audit', '--no-fund'], { cwd: repoRoot, stdio: 'inherit', shell: process.platform === 'win32' });
  if (install.status !== 0) throw new Error('npm install failed: run it from the repository root to link the new app.');

  info.tree(`[new-app] next steps for apps/${name}`, {
    '1': `cp apps/${name}/env/env.dev.example apps/${name}/env/.env.dev, then set BASE_URL and persona credentials`,
    '2': `apps/${name}/app.config.cjs: the app's personas (or [] for an app without login)`,
    '3': `apps/${name}/pages/appPages/LoginPage.ts: the sign-in form's locators (capture with npm run codegen -w apps/${name})`,
    '4': `npm run auth -w apps/${name}, then npm run test -w apps/${name}`,
    '5': `replace the example specs and nav map entries with the app's own`,
  });
  info.log(`[new-app] folder: ${target}`);
}

try {
  main();
} catch (e) {
  error.failed('npm run new-app', { message: (e as Error).message });
  process.exit(1);
}
