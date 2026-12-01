/**
 * Locator discovery from the command line, for screens a URL reaches directly.
 * For a screen behind clicks (a dialog, step 3 of a wizard), call discoverLocators() from a spec
 * at that point instead (core/locators/discover.ts).
 *
 *   npm run locators:discover -- --url /login --scaffold LoginPage --dir auth
 *   npm run locators:discover -- --url /login --fill LoginPage
 *   npm run locators:discover -- --url https://shop.example/cart --region "role=main" --persona user --fill CartPage
 *
 * Runs for the current app (its npm script runs in apps/<app>/).
 *
 *   --url       path (against BASE_URL of the app's env/.env.<TEST_ENV>) or absolute URL
 *   --fill      existing page (its definePage name) whose empty registry keys to fill
 *   --scaffold  new page name to create; --dir is its folder under pages/elements/
 *   --region    registry-syntax locator for the part of the page to read (default: whole page)
 *   --persona   open with that persona's saved session (<app>/playwright/.auth/<TEST_ENV>/<persona>.json)
 *   --headed    show the browser;  --force  let --scaffold overwrite existing files
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { chromium } from '@playwright/test';
import { error, info } from '@void.01/advanced-logger';
import { AppContext } from '../core/app/AppContext.cjs';
import { Environment, resolveRunKnobs } from '../core/app/environment.cjs';
import { discoverLocators } from '../core/locators/discover';
import { loadPageObjects } from '../core/locators/pages';

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

async function main(): Promise<void> {
  const url = arg('url');
  const fillName = arg('fill');
  const scaffoldName = arg('scaffold');
  if (!url || !!fillName === !!scaffoldName) {
    throw new Error('usage: --url <path|url> and exactly one of --fill <Page> or --scaffold <Page> [--dir <folder>]');
  }

  // An absolute URL needs no env file; a path needs BASE_URL from env/.env.<TEST_ENV>.
  const app = AppContext.current();
  const environment = Environment.current();
  let baseURL: string | undefined;
  try {
    environment.load();
    baseURL = process.env.BASE_URL;
  } catch (e) {
    if (!/^https?:\/\//.test(url)) throw e;
  }

  const persona = arg('persona');
  const storageState = persona ? path.join(app.authDir(environment.testEnv), `${persona}.json`) : undefined;
  if (storageState && !fs.existsSync(storageState)) throw new Error(`No saved session for ${persona}: run npm run auth first.`);

  let fill: object | undefined;
  if (fillName) {
    const pages = await loadPageObjects();
    fill = pages.get(fillName);
    if (!fill) throw new Error(`No page named ${fillName} under ${app.display(app.elementsDir)} (known: ${[...pages.keys()].join(', ') || 'none'}).`);
  }

  const knobs = resolveRunKnobs();
  const browser = await chromium.launch({ channel: knobs.channel, headless: !process.argv.includes('--headed') });
  try {
    const context = await browser.newContext({ baseURL, storageState, viewport: { width: 1280, height: 720 } });
    const page = await context.newPage();
    info.navigate(`Discover: ${url}`);
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => undefined);
    await discoverLocators(page, {
      region: arg('region'),
      fill,
      scaffold: scaffoldName ? { name: scaffoldName, dir: arg('dir') ?? '', force: process.argv.includes('--force') } : undefined,
    });
  } finally {
    await browser.close();
  }
}

main().catch((e) => {
  error.failed('npm run locators:discover', { message: (e as Error).message });
  process.exit(1);
});
