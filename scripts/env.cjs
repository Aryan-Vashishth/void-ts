/**
 * Single source of TEST_ENV and the env-file resolution it drives. CommonJS on purpose:
 * playwright.config.ts and tests/auth.setup.ts are transpiled to CJS and `require()` this
 * (no package.json "type": "module" in this repo), while scripts/codegen.mjs and
 * scripts/run-recorder.mjs (native ESM) `import` it via Node's CJS interop. A real .mjs
 * here breaks the require() side, since `require()` cannot load an ES module synchronously.
 *
 * TEST_ENV precedence: shell env var > env/settings.env (a committed settings file,
 * TEST_ENV=<env>, for "what I'm working against right now" without retyping it every
 * command) > the built-in default. A shell value always wins.
 */
const dotenv = require('dotenv');
const fs = require('node:fs');
const path = require('node:path');
const { info } = require('@void.01/advanced-logger');

const REPO_ROOT = path.resolve(__dirname, '..');
const SETTINGS_ENV_PATH = path.join(REPO_ROOT, 'env', 'settings.env');
const SECRETS_PATH = path.join(REPO_ROOT, 'env', 'secrets.env');
const DEFAULT_TEST_ENV = 'dev';
// A deliberately blunt block: this suite creates and edits data, so it never targets
// production by accident. Remove a name here only after the suite has a prod-safe subset.
const BLOCKED_TEST_ENVS = ['prod', 'production'];
const TEST_ENV_PATTERN = /^[a-z0-9-]+$/;

function sourceLabel(source) {
  if (source === 'shell') return 'from shell';
  if (source === 'file') return 'from env/settings.env';
  return 'default';
}

// Reads env/settings.env's own values without mutating process.env: dotenv.config() would,
// and would also silently skip TEST_ENV if the shell already set it, which hides a conflict.
function readSettingsEnvFile() {
  if (!fs.existsSync(SETTINGS_ENV_PATH)) return { exists: false, parsed: {} };
  return { exists: true, parsed: dotenv.parse(fs.readFileSync(SETTINGS_ENV_PATH)) };
}

function resolveTestEnv() {
  const shellValue = process.env.TEST_ENV || null;
  const file = readSettingsEnvFile();
  const fileValue = file.parsed.TEST_ENV && file.parsed.TEST_ENV.trim() ? file.parsed.TEST_ENV : null;

  // A settings file with an empty TEST_ENV is almost always a typo, not "use the default".
  if (file.exists && fileValue === null && !shellValue) {
    throw new Error('env/settings.env exists but has no TEST_ENV value: set one (TEST_ENV=<env>) or delete the file.');
  }

  let rawValue;
  let source;
  let conflictFileValue = null;
  if (shellValue) {
    rawValue = shellValue;
    source = 'shell';
    if (fileValue && fileValue !== shellValue) conflictFileValue = fileValue;
  } else if (fileValue) {
    rawValue = fileValue;
    source = 'file';
  } else {
    rawValue = DEFAULT_TEST_ENV;
    source = 'default';
  }

  // Trim and validate before the prod check, so "PROD" or "prod " can't slip past it
  // (Windows filenames are case-insensitive and would still resolve env/.env.prod).
  const value = rawValue.trim();
  if (!TEST_ENV_PATTERN.test(value)) {
    throw new Error(`TEST_ENV=${rawValue} (${sourceLabel(source)}) is invalid: use lowercase letters, digits and hyphens only`);
  }
  if (BLOCKED_TEST_ENVS.includes(value)) {
    throw new Error(`TEST_ENV=${value} is blocked: production targets are disabled (scripts/env.cjs BLOCKED_TEST_ENVS).`);
  }
  return { value, source, conflictFileValue };
}

const resolved = resolveTestEnv();
const TEST_ENV = resolved.value;
const TEST_ENV_SOURCE = resolved.source;
// The file's differing value, only when the shell won over a genuinely different file value.
const TEST_ENV_CONFLICT = resolved.conflictFileValue;
process.env.TEST_ENV = TEST_ENV;

// Run knobs that live next to TEST_ENV in env/settings.env. Same precedence: a shell value
// wins, which is why the npm scripts (they set QA_PROFILE) still pick their own profile.
const SETTINGS_ENV_KNOBS = ['QA_SLOWMO', 'QA_PROFILE', 'QA_BROWSER'];
(function applySettingsEnvKnobs() {
  const { parsed } = readSettingsEnvFile();
  for (const key of SETTINGS_ENV_KNOBS) {
    if (process.env[key] === undefined && parsed[key] !== undefined && parsed[key].trim()) {
      process.env[key] = parsed[key].trim();
    }
  }
})();

// The run knobs, resolved and validated in ONE place so playwright.config.ts (which applies
// them) and scripts/run-recorder.mjs (which records them) never disagree about what a run did.
const RUN_PROFILES = ['watch', 'standard', 'fast'];
const BROWSER_CHANNELS = { chromium: undefined, chrome: 'chrome', edge: 'msedge' };
const DEFAULT_WATCH_SLOWMO = 400;
function resolveRunKnobs() {
  const profile = (process.env.QA_PROFILE || '').trim() || 'standard';
  if (!RUN_PROFILES.includes(profile)) {
    throw new Error(`QA_PROFILE=${profile} is invalid: use watch, standard or fast.`);
  }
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
  return {
    profile,
    browser,
    channel: BROWSER_CHANNELS[browser],
    watchSlowMo,
    // What this run actually applies: the other profiles never slow down.
    slowMo: profile === 'watch' ? watchSlowMo : 0,
  };
}

function loadEnv() {
  const envPath = path.join(REPO_ROOT, 'env', `.env.${TEST_ENV}`);
  if (!fs.existsSync(envPath)) {
    throw new Error(
      `env/.env.${TEST_ENV} not found (TEST_ENV=${TEST_ENV} ${sourceLabel(TEST_ENV_SOURCE)}). ` +
        `Copy env/env.${TEST_ENV}.example to env/.env.${TEST_ENV} and fill it in (see references/setup.md).`
    );
  }
  dotenv.config({ path: envPath });
  applySharedSecrets();
  return envPath;
}

// env/secrets.env holds credentials shared by every TEST_ENV (an OTP mailbox API key, a
// third-party service key), so they are set once instead of copied into every env file.
// Every key in it is loaded. A shell value wins; a key set in both env/secrets.env and
// env/.env.<TEST_ENV> is refused, so it is never ambiguous which one a run used. Called from
// loadEnv(), so the main process (run-recorder's secret redaction) sees the values too.
function applySharedSecrets() {
  if (!fs.existsSync(SECRETS_PATH)) return;
  const secretsParsed = dotenv.parse(fs.readFileSync(SECRETS_PATH));
  const inEnvFile = inEnvFileChecker();
  for (const [key, raw] of Object.entries(secretsParsed)) {
    const value = raw && raw.trim();
    if (!value) continue;
    if (inEnvFile(key)) {
      throw new Error(`${key} is set in both env/secrets.env and env/.env.${TEST_ENV}: remove it from one.`);
    }
    if (!process.env[key]) process.env[key] = value;
  }
}

function inEnvFileChecker() {
  const envFilePath = path.join(REPO_ROOT, 'env', `.env.${TEST_ENV}`);
  const parsed = fs.existsSync(envFilePath) ? dotenv.parse(fs.readFileSync(envFilePath)) : {};
  return (key) => !!(parsed[key] && parsed[key].trim());
}

// Keys an OTP provider needs for automatic mode. Extend this when you add a provider to
// utils/otp/otpFetcher.ts.
const OTP_AUTO_KEYS = ['MAILSAC_API_KEY'];

/**
 * Which OTP mode this run uses, logged once (main process only):
 *   OTP_MODE=manual  always manual: the headed setup browser pauses for a human.
 *   OTP_MODE=auto    always auto; throws if the provider's keys are missing.
 *   unset            auto when every OTP_AUTO_KEYS key is set, else manual.
 * Only matters when the app shows an OTP gate (OTP_URL_PATTERN, see utils/auth/login.ts).
 */
function resolveOtpMode() {
  const raw = (process.env.OTP_MODE || '').trim();
  const missing = OTP_AUTO_KEYS.filter((key) => !process.env[key]);
  let mode;
  let logLine;
  if (raw === 'manual') {
    mode = 'manual';
    logLine = '[otp] mode=manual (OTP_MODE=manual)';
  } else if (raw === 'auto') {
    if (missing.length) throw new Error(`OTP_MODE=auto but ${missing.join(', ')} is not set (env/secrets.env or shell).`);
    mode = 'auto';
    logLine = '[otp] mode=auto (OTP_MODE=auto)';
  } else if (raw) {
    throw new Error(`OTP_MODE=${raw} is invalid: use manual or auto, or leave it unset.`);
  } else if (missing.length === 0) {
    mode = 'auto';
    logLine = '[otp] mode=auto (provider credentials found)';
  } else {
    mode = 'manual';
    logLine = `[otp] mode=manual (no ${missing.join(', ')}; set it in env/secrets.env for automatic OTP)`;
  }
  if (process.env.TEST_WORKER_INDEX === undefined) info.log(logLine);
  return mode;
}

module.exports = { TEST_ENV, TEST_ENV_SOURCE, TEST_ENV_CONFLICT, loadEnv, resolveOtpMode, resolveRunKnobs };
