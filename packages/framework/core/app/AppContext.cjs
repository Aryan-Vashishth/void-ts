'use strict';
/**
 * The application under test: its root folder and every path derived from it. The single place
 * that knows an app's layout, so nothing else hardcodes `env/`, `pages/locators/` or
 * `docs/nav-map/` (docs/decisions/0016-one-package-per-application.md).
 *
 *   apps/<app>/
 *     app.config.cjs      name and personas (below)
 *     playwright.config.ts  defineAppConfig({ root: __dirname })
 *     env/                settings.env, env.<env>.example, .env.<env> + secrets.env (gitignored)
 *     pages/              elements/ (definePage trees), locators/ (registries), appPages/ (page objects)
 *     fixtures/           ui.ts, api.ts: the app's test bases
 *     helpers/            app-specific logic
 *     tests/              ui/, api/, manuals/, auth.setup.ts
 *     docs/               nav-map.md + nav-map/ (screens/), coverage/, test-plans/, runs/
 *
 * The current app is the one whose root is in VOID_APP_ROOT (set by defineAppConfig, inherited
 * by Playwright workers), else the nearest folder above the working directory holding
 * app.config.cjs (an app's npm scripts run there). CommonJS so the .mjs scripts, the .cjs env
 * resolver and TypeScript can all load it.
 */
const fs = require('node:fs');
const path = require('node:path');

const CONFIG_FILE = 'app.config.cjs';
const APP_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

class AppContext {
  /** @param {string} root absolute path of the app's folder */
  constructor(root) {
    this.root = path.resolve(root);
    const file = path.join(this.root, CONFIG_FILE);
    if (!fs.existsSync(file)) throw new Error(`${file} not found: an app folder needs an ${CONFIG_FILE} (see templates/app).`);
    /** @type {{ name: string, personas?: Array<{ name: string, emailVar: string, passwordVar: string }>, adhocSlots?: string[] }} */
    this.config = require(file);
    if (!APP_NAME.test(this.config.name || '')) {
      throw new Error(`${file}: name "${this.config.name}" must be kebab-case (it names the app in logs, records and CI).`);
    }
  }

  /** The app this process runs for. Throws, naming both lookups, when there is none. */
  static current() {
    const root = process.env.VOID_APP_ROOT || AppContext.findRoot(process.cwd());
    if (!root) {
      throw new Error(
        `No application found: VOID_APP_ROOT is unset and no ${CONFIG_FILE} is in ${process.cwd()} or above. ` +
          'Run app commands from the app folder (npm run <script> -w apps/<app>).'
      );
    }
    if (!AppContext.cache || AppContext.cache.root !== path.resolve(root)) AppContext.cache = new AppContext(root);
    return AppContext.cache;
  }

  /** The nearest folder at or above `dir` holding app.config.cjs, or undefined. */
  static findRoot(dir) {
    for (let current = path.resolve(dir); ; current = path.dirname(current)) {
      if (fs.existsSync(path.join(current, CONFIG_FILE))) return current;
      if (path.dirname(current) === current) return undefined;
    }
  }

  get name() {
    return this.config.name;
  }

  /** Credential personas: each registers only when both its env vars are set. */
  get personas() {
    return this.config.personas || [];
  }

  /** Session slots captured by hand (npm run auth:adhoc). */
  get adhocSlots() {
    return this.config.adhocSlots || [];
  }

  resolve(...segments) {
    return path.join(this.root, ...segments);
  }

  /** Repo-style relative path for messages: "apps/shop/env/.env.dev". */
  display(absolute) {
    return path.relative(AppContext.repoRoot(this.root), absolute).replace(/\\/g, '/');
  }

  get envDir() {
    return this.resolve('env');
  }
  authDir(testEnv) {
    return this.resolve('playwright', '.auth', testEnv);
  }
  get elementsDir() {
    return this.resolve('pages', 'elements');
  }
  get locatorsDir() {
    return this.resolve('pages', 'locators');
  }
  get testsDir() {
    return this.resolve('tests');
  }
  layerDir(layer) {
    return this.resolve('tests', layer);
  }
  get docsDir() {
    return this.resolve('docs');
  }
  get runsDir() {
    return this.resolve('docs', 'runs');
  }
  get coverageDir() {
    return this.resolve('docs', 'coverage');
  }
  get navMapIndex() {
    return this.resolve('docs', 'nav-map.md');
  }
  get navMapDir() {
    return this.resolve('docs', 'nav-map');
  }
  get screensDir() {
    return this.resolve('docs', 'nav-map', 'screens');
  }
  get resultsDir() {
    return this.resolve('test-results');
  }
  get archiveDir() {
    return this.resolve('test-results-archive');
  }
  get reportDir() {
    return this.resolve('playwright-report');
  }
  get inProgressDir() {
    return this.resolve('.run-in-progress');
  }
  get discoveryDir() {
    return this.resolve('.locator-discovery');
  }

  /** The repository root: the nearest folder above `dir` with a .git entry (or `dir` itself). */
  static repoRoot(dir) {
    for (let current = path.resolve(dir); ; current = path.dirname(current)) {
      if (fs.existsSync(path.join(current, '.git'))) return current;
      if (path.dirname(current) === current) return path.resolve(dir);
    }
  }
}

module.exports = { AppContext, APP_CONFIG_FILE: CONFIG_FILE };
