import { defineConfig, devices } from '@playwright/test';
import * as path from 'node:path';
import { info, warn } from '@void.01/advanced-logger';
import { TEST_ENV, TEST_ENV_SOURCE, TEST_ENV_CONFLICT, loadEnv, resolveRunKnobs } from './scripts/env.cjs';
import { CREDENTIAL_ROLES, ADHOC_SLOTS, personaStatus } from './scripts/personas.cjs';

// Playwright re-evaluates this file in every worker process, so bootstrap logging is guarded
// to print once, in the main process. Printed before loadEnv() so the source is visible even
// if that call throws (a missing env/.env.<TEST_ENV> file).
const isMainProcess = process.env.TEST_WORKER_INDEX === undefined;

// Offline: framework unit tests only (`npm run test:unit` sets QA_OFFLINE=1). They need no app,
// so they must not need an env file either: a fresh clone can run them before any setup. Only
// the unit project registers, so nothing can reach an app with an unloaded env.
const OFFLINE = process.env.QA_OFFLINE === '1';

if (isMainProcess) {
  if (OFFLINE) {
    info.log('[env] offline (QA_OFFLINE=1): unit project only, no env file loaded');
  } else {
    const sourceText =
      TEST_ENV_SOURCE === 'shell' ? 'from shell' : TEST_ENV_SOURCE === 'file' ? 'from env/settings.env' : 'default';
    info.log(`[env] TEST_ENV=${TEST_ENV} (${sourceText})`);
    if (TEST_ENV_CONFLICT) {
      warn.log(`[env] shell TEST_ENV=${TEST_ENV} is overriding env/settings.env (${TEST_ENV_CONFLICT}). Using ${TEST_ENV}.`);
    }
  }
}

if (!OFFLINE) loadEnv();

const BASE_URL = process.env.BASE_URL;
if (!OFFLINE && !BASE_URL) {
  throw new Error(
    `BASE_URL is not set in env/.env.${TEST_ENV}. Copy env/env.${TEST_ENV}.example there and fill it in (see references/setup.md).`
  );
}

// Which personas have what they need to run: a credential pair from env, or (ad-hoc slots)
// a saved session file. Only those register as projects.
const AUTH_DIR = path.join(__dirname, 'playwright', '.auth', TEST_ENV);
const { registered: registeredPersonas, skipped: skippedPersonas } = OFFLINE
  ? { registered: [] as string[], skipped: [] as Array<{ name: string; reason: string }> }
  : personaStatus(AUTH_DIR);

if (isMainProcess && !OFFLINE) {
  info.log(`[personas] Registered: ${registeredPersonas.length ? registeredPersonas.join(', ') : '(none)'}`);
  if (skippedPersonas.length) {
    info.log(`[personas] Skipped: ${skippedPersonas.map((p) => `${p.name} (${p.reason})`).join('; ')}`);
  }
}

/**
 * Run profiles. Set QA_PROFILE, or use the npm scripts which set it for you.
 *
 *   watch    headed, maximized window, traces on, slow motion. "I want to see what it's doing."
 *   standard headless, traces on, video on failure. The default.
 *   fast     headless, traces only on failure. Big sweeps and CI.
 *
 * QA_PROFILE, QA_BROWSER (chromium | chrome | edge) and QA_SLOWMO are resolved and validated
 * in scripts/env.cjs, the same resolver run-recorder.mjs reads, so a run's record can't
 * disagree with what the run applied. Full option set: references/playwright-capabilities.md
 */
const knobs = resolveRunKnobs();

const profiles = {
  watch: {
    trace: 'on' as const,
    video: 'off' as const,
    screenshot: 'only-on-failure' as const,
    headless: false,
    slowMo: knobs.watchSlowMo,
  },
  standard: {
    // Traces on for every test: QA reviews them routinely, not just on failure.
    trace: 'on' as const,
    video: 'retain-on-failure' as const,
    screenshot: 'only-on-failure' as const,
    headless: true,
    slowMo: 0,
  },
  fast: {
    trace: 'retain-on-failure' as const,
    video: 'off' as const,
    screenshot: 'only-on-failure' as const,
    headless: true,
    slowMo: 0,
  },
}[knobs.profile as 'watch' | 'standard' | 'fast'];

// A headed run opens maximized and lets the page fill the window (viewport null drops the
// preset's fixed 1280x720). Headless keeps the fixed viewport, since null there falls back to
// Chromium's small default. So watch runs at the screen's size and standard/fast at 1280x720:
// a spec that fails in only one of them is usually a responsive-layout difference, not
// flakiness. The preset's deviceScaleFactor must go with the viewport ("deviceScaleFactor
// with a null viewport" is refused).
const { deviceScaleFactor: _presetScale, ...desktopChromeNoViewport } = devices['Desktop Chrome'];
const personaUse = profiles.headless ? devices['Desktop Chrome'] : { ...desktopChromeNoViewport, viewport: null };

const credentialPersonas = CREDENTIAL_ROLES.map((r: { name: string }) => r.name).filter((name: string) =>
  registeredPersonas.includes(name)
);
// Framework-only specs that persona projects must not collect.
const EXAMPLES_DIR = ['**/examples/**', '**/unit/**'];
const adhocPersonas =(ADHOC_SLOTS as string[]).filter((slot) => registeredPersonas.includes(slot));

export default defineConfig({
  testDir: './tests',

  // One shared run id for advanced-logger across all workers.
  globalSetup: './global-setup.ts',

  // Tests must not depend on each other's leftovers, so parallel is safe and much faster.
  fullyParallel: true,

  // Fail the run if someone commits a test.only.
  forbidOnly: !!process.env.CI,

  // Screen-manual specs (tagged @manual) rewrite docs/nav-map/screens/, so they run only when
  // asked for: `npm run manuals` sets QA_MANUALS=1 and greps them (docs/decisions/0015).
  grepInvert: process.env.QA_MANUALS === '1' ? undefined : /@manual/,

  // One retry locally to tell a real failure from a blip; two in CI.
  retries: process.env.CI ? 2 : 1,

  // run-recorder.mjs must stay last: it moves test-results/ contents in onEnd().
  reporter: [
    ['list'],
    // open: 'never': the report is served explicitly with `npm run report`.
    ['html', { open: 'never' }],
    // Writes docs/runs/<ISO-timestamp>.json after every invocation: the pass/fail/flaky
    // history that run evidence, the nav map and coverage records cite.
    ['./scripts/run-recorder.mjs'],
  ],

  use: {
    baseURL: BASE_URL,

    trace: profiles.trace,
    video: profiles.video,
    screenshot: profiles.screenshot,
    headless: profiles.headless,
    launchOptions: { slowMo: profiles.slowMo, args: ['--start-maximized'] },
    channel: knobs.channel,

    // Prefer data-testid over CSS. Ask the dev team to add these where an element has no
    // accessible name.
    testIdAttribute: 'data-testid',

    // Pinned so date-boundary bugs reproduce regardless of whose laptop ran the test.
    timezoneId: process.env.QA_TIMEZONE || 'UTC',
    locale: 'en-US',

    // Shared QA environments can be slow under load. Generous but finite: a hang should fail,
    // not stall the suite.
    actionTimeout: 15_000,
    navigationTimeout: 30_000,
  },

  projects: [
    // Runs first: logs in each persona with credentials, writes playwright/.auth/<env>/<persona>.json.
    // Always headed, so a real browser is already up for a human if a login hits an OTP gate
    // in manual mode (headless has nobody to resume a pause). Registered only when some persona
    // has credentials: auth.setup.ts refuses to load without one, and an always-registered setup
    // project would then break collection for every other project (unit tests included).
    ...(credentialPersonas.length
      ? [
          {
            name: 'setup',
            testMatch: /auth\.setup\.ts/,
            use: { ...desktopChromeNoViewport, headless: false, viewport: null },
          },
        ]
      : []),

    // One project per persona with credentials. Start with one account; add the rest to
    // env/.env.<TEST_ENV> later and they appear automatically.
    ...credentialPersonas.map((name: string) => ({
      name,
      dependencies: ['setup'],
      testIgnore: EXAMPLES_DIR,
      use: { ...personaUse, storageState: `playwright/.auth/${TEST_ENV}/${name}.json` },
    })),

    // Ad-hoc sessions from `npm run auth:adhoc`: the engineer signed in by hand, so there are
    // no credentials to replay and no setup dependency. Registered only when the file exists.
    ...adhocPersonas.map((name) => ({
      name,
      testIgnore: EXAMPLES_DIR,
      use: { ...personaUse, storageState: `playwright/.auth/${TEST_ENV}/${name}.json` },
    })),

    // Framework examples against public demo apps (tests/examples/): no persona, no saved
    // session. Opt-in (QA_EXAMPLES=1, or `npm run test:examples`) so an ordinary run or CI never
    // reaches a third-party site. Delete with the examples.
    ...(process.env.QA_EXAMPLES === '1' && !OFFLINE
      ? [
          {
            name: 'examples',
            testMatch: /examples[\\/].*\.spec\.ts$/,
            use: { ...personaUse },
          },
        ]
      : []),

    // Framework unit tests (tests/unit/): pure functions, no browser, no app. --project=unit.
    {
      name: 'unit',
      testMatch: /unit[\\/].*\.spec\.ts$/,
    },
  ],
});
