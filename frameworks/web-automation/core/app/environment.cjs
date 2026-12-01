'use strict';
/**
 * Which environment the current app's tests run against (TEST_ENV) and the env files that
 * drive it. Everything resolves against the current app (AppContext), lazily: nothing is read
 * at require time, so an app's playwright.config.ts can name its root first, and framework
 * code that never needs an environment (the unit tests) never touches one.
 *
 * TEST_ENV precedence: shell > <app>/env/settings.env (committed) > the default, `dev`.
 * CommonJS: the TypeScript config and the .mjs scripts both load it.
 */
const dotenv = require('dotenv');
const fs = require('node:fs');
const path = require('node:path');
const { AppContext } = require('./AppContext.cjs');

const DEFAULT_TEST_ENV = 'dev';
// A deliberately blunt block: suites create and edit data, so they never target production
// by accident. Remove a name here only after an app has a prod-safe subset.
const BLOCKED_TEST_ENVS = ['prod', 'production'];
const TEST_ENV_PATTERN = /^[a-z0-9-]+$/;
// Run knobs that live next to TEST_ENV in settings.env; a shell value wins.
const SETTINGS_ENV_KNOBS = ['QA_SLOWMO', 'QA_PROFILE', 'QA_BROWSER'];

const RUN_PROFILES = ['watch', 'standard', 'fast'];
const BROWSER_CHANNELS = { chromium: undefined, chrome: 'chrome', edge: 'msedge' };
const DEFAULT_WATCH_SLOWMO = 400;

// Keys an OTP provider needs for automatic mode. Extend when you add a provider (auth/otp/).
const OTP_AUTO_KEYS = ['MAILSAC_API_KEY'];

/** One app's environment files and the TEST_ENV resolved for it. */
class Environment {
  /** @param {AppContext} app */
  constructor(app) {
    this.app = app;
    this.settingsFile = path.join(app.envDir, 'settings.env');
    this.secretsFile = path.join(app.envDir, 'secrets.env');
    const resolved = this.resolveTestEnv();
    this.testEnv = resolved.value;
    /** 'shell' | 'file' | 'default' */
    this.source = resolved.source;
    /** The settings file's differing value, when the shell overrode it. */
    this.conflict = resolved.conflict;
    process.env.TEST_ENV = this.testEnv;
    this.applySettingsKnobs();
  }

  /** The environment of the current app, resolved once per app per process. */
  static current() {
    const app = AppContext.current();
    if (!Environment.cache || Environment.cache.app.root !== app.root) Environment.cache = new Environment(app);
    return Environment.cache;
  }

  get envFile() {
    return path.join(this.app.envDir, `.env.${this.testEnv}`);
  }

  get exampleFile() {
    return path.join(this.app.envDir, `env.${this.testEnv}.example`);
  }

  sourceLabel() {
    if (this.source === 'shell') return 'from shell';
    if (this.source === 'file') return `from ${this.app.display(this.settingsFile)}`;
    return 'default';
  }

  /** Loads .env.<TEST_ENV> (and secrets.env) into process.env. Throws naming the fix when missing. */
  load() {
    if (!fs.existsSync(this.envFile)) {
      throw new Error(
        `${this.app.display(this.envFile)} not found (TEST_ENV=${this.testEnv} ${this.sourceLabel()}). ` +
          `Copy ${this.app.display(this.exampleFile)} to it and fill it in (see references/setup.md).`
      );
    }
    dotenv.config({ path: this.envFile });
    this.applySharedSecrets();
    return this.envFile;
  }

  resolveTestEnv() {
    const shellValue = process.env.TEST_ENV || null;
    const parsed = this.readSettings();
    const fileValue = parsed.values.TEST_ENV && parsed.values.TEST_ENV.trim() ? parsed.values.TEST_ENV : null;
    // A settings file with an empty TEST_ENV is almost always a typo, not "use the default".
    if (parsed.exists && fileValue === null && !shellValue) {
      throw new Error(`${this.app.display(this.settingsFile)} has no TEST_ENV value: set one (TEST_ENV=<env>) or delete the file.`);
    }
    let raw = DEFAULT_TEST_ENV;
    let source = 'default';
    let conflict = null;
    if (shellValue) {
      raw = shellValue;
      source = 'shell';
      if (fileValue && fileValue !== shellValue) conflict = fileValue;
    } else if (fileValue) {
      raw = fileValue;
      source = 'file';
    }
    // Trim and validate before the prod check, so "PROD" or "prod " can't slip past it.
    const value = raw.trim();
    if (!TEST_ENV_PATTERN.test(value)) throw new Error(`TEST_ENV=${raw} is invalid: use lowercase letters, digits and hyphens only`);
    if (BLOCKED_TEST_ENVS.includes(value)) throw new Error(`TEST_ENV=${value} is blocked: production targets are disabled.`);
    return { value, source, conflict };
  }

  // Reads settings.env without mutating process.env (dotenv.config would, and would hide a conflict).
  readSettings() {
    if (!fs.existsSync(this.settingsFile)) return { exists: false, values: {} };
    return { exists: true, values: dotenv.parse(fs.readFileSync(this.settingsFile)) };
  }

  applySettingsKnobs() {
    const { values } = this.readSettings();
    for (const key of SETTINGS_ENV_KNOBS) {
      if (process.env[key] === undefined && values[key] !== undefined && values[key].trim()) process.env[key] = values[key].trim();
    }
  }

  // secrets.env holds credentials shared by every TEST_ENV of this app, set once. A shell value
  // wins; a key set in both secrets.env and the env file is refused, so it is never ambiguous.
  applySharedSecrets() {
    if (!fs.existsSync(this.secretsFile)) return;
    const secrets = dotenv.parse(fs.readFileSync(this.secretsFile));
    const envValues = dotenv.parse(fs.readFileSync(this.envFile));
    for (const [key, raw] of Object.entries(secrets)) {
      const value = raw && raw.trim();
      if (!value) continue;
      if (envValues[key] && envValues[key].trim()) {
        throw new Error(`${key} is set in both ${this.app.display(this.secretsFile)} and ${this.app.display(this.envFile)}: remove it from one.`);
      }
      if (!process.env[key]) process.env[key] = value;
    }
  }
}

/**
 * The run knobs, resolved and validated in ONE place so the config (which applies them) and the
 * run recorder (which records them) never disagree about what a run did.
 */
function resolveRunKnobs() {
  const profile = (process.env.QA_PROFILE || '').trim() || 'standard';
  if (!RUN_PROFILES.includes(profile)) throw new Error(`QA_PROFILE=${profile} is invalid: use watch, standard or fast.`);
  const browser = (process.env.QA_BROWSER || '').trim().toLowerCase() || 'chromium';
  // Own keys only: `in` would also accept inherited names such as "constructor".
  if (!Object.prototype.hasOwnProperty.call(BROWSER_CHANNELS, browser)) {
    throw new Error(`QA_BROWSER=${process.env.QA_BROWSER} is invalid: use chromium, chrome or edge.`);
  }
  const rawSlowMo = (process.env.QA_SLOWMO || '').trim();
  const watchSlowMo = rawSlowMo ? Number(rawSlowMo) : DEFAULT_WATCH_SLOWMO;
  if (!Number.isFinite(watchSlowMo) || watchSlowMo < 0) {
    throw new Error(`QA_SLOWMO=${process.env.QA_SLOWMO} is invalid: use a non-negative number of milliseconds.`);
  }
  return { profile, browser, channel: BROWSER_CHANNELS[browser], watchSlowMo, slowMo: profile === 'watch' ? watchSlowMo : 0 };
}

/**
 * 'auto' or 'manual' OTP retrieval:
 *   OTP_MODE=manual  the headed setup browser pauses for a human
 *   OTP_MODE=auto    throws if the provider's keys are missing
 *   unset            auto when every OTP_AUTO_KEYS key is set, else manual
 */
function resolveOtpMode() {
  const raw = (process.env.OTP_MODE || '').trim();
  const missing = OTP_AUTO_KEYS.filter((key) => !process.env[key]);
  if (raw === 'manual') return { mode: 'manual', reason: 'OTP_MODE=manual' };
  if (raw === 'auto') {
    if (missing.length) throw new Error(`OTP_MODE=auto but ${missing.join(', ')} is not set (env/secrets.env or shell).`);
    return { mode: 'auto', reason: 'OTP_MODE=auto' };
  }
  if (raw) throw new Error(`OTP_MODE=${raw} is invalid: use manual or auto, or leave it unset.`);
  if (missing.length === 0) return { mode: 'auto', reason: 'provider credentials found' };
  return { mode: 'manual', reason: `no ${missing.join(', ')}; set it in env/secrets.env for automatic OTP` };
}

module.exports = { Environment, resolveRunKnobs, resolveOtpMode };
