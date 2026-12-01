import * as fs from 'node:fs';
import * as path from 'node:path';
import { defineConfig, type PlaywrightTestConfig, type Project } from '@playwright/test';
import { info, warn } from '@void.01/advanced-logger';
import { AppContext } from '../core/app/AppContext.cjs';
import { Environment, resolveRunKnobs } from '../core/app/environment.cjs';
import { PersonaStatus } from '../core/app/personas.cjs';
import { VoidError } from '../core/errors';
import { TestLayer } from './TestLayer';

/**
 * The Playwright config of one application under test. Every app's playwright.config.ts is:
 *
 *   import { defineAppConfig } from '@void-ts/web-automation/config/defineAppConfig';
 *   export default defineAppConfig({ root: __dirname });
 *
 * so each app runs on its own (npm test -w apps/<app>): its own env files, personas, saved
 * sessions, report, results and run records, never another app's (docs/decisions/0016).
 *
 * Projects are one per test layer and persona: `ui:user`, `api:user`, `ui:admin`, ... Layers are
 * isolated (docs/decisions/0017): each has its own folder under tests/, its own fixtures, and
 * its own browser policy (API projects never launch a browser; the manuals layer registers
 * only with QA_MANUALS=1). An app that declares no personas gets one project per layer (`ui`,
 * `api`), with no saved session. Select with --project, e.g. `--project "ui:*"`.
 */
export interface AppConfigOptions {
  /** The app's folder: pass `__dirname` from its playwright.config.ts. */
  root: string;
}

const FRAMEWORK_ROOT = path.resolve(__dirname, '..');
const isMainProcess = process.env.TEST_WORKER_INDEX === undefined;

export function defineAppConfig(options: AppConfigOptions): PlaywrightTestConfig {
  assertOneDriveCase();
  // Named first, before anything resolves a path: workers inherit it, and every framework
  // module that needs the app (env, registry, nav map, run records) reads it from here.
  process.env.VOID_APP_ROOT = path.resolve(options.root);
  process.env.VOID_LOG_CONFIG ??= loggerConfigFor(options.root);
  const app = AppContext.current();
  const environment = Environment.current();
  logOnce(() => {
    info.log(`[app] ${app.name} (${app.display(app.root)})`);
    info.log(`[env] TEST_ENV=${environment.testEnv} (${environment.sourceLabel()})`);
    if (environment.conflict) warn.log(`[env] shell TEST_ENV=${environment.testEnv} overrides settings.env (${environment.conflict}).`);
  });

  environment.load();
  const baseURL = process.env.BASE_URL;
  if (!baseURL) throw new Error(`BASE_URL is not set in ${app.display(environment.envFile)}.`);

  const personas = new PersonaStatus(app, environment.testEnv);
  const status = personas.summary();
  logOnce(() => {
    info.log(`[personas] Registered: ${status.registered.length ? status.registered.join(', ') : app.personas.length ? '(none)' : '(app declares none: anonymous projects)'}`);
    if (status.skipped.length) info.log(`[personas] Skipped: ${status.skipped.map((p) => `${p.name} (${p.reason})`).join('; ')}`);
  });

  const knobs = resolveRunKnobs();
  const profile = RUN_PROFILES[knobs.profile as keyof typeof RUN_PROFILES];
  const layers = TestLayer.forApp(app);

  return defineConfig({
    // Relative, so Playwright resolves it against the config file like every project's testDir:
    // an absolute path built here can differ in drive-letter case on Windows (D: vs d:), and
    // Playwright then fails to match a spec to the file it is collecting.
    testDir: 'tests',
    globalSetup: path.join(FRAMEWORK_ROOT, 'global-setup.ts'),
    // Tests must not depend on each other's leftovers, so parallel is safe and much faster.
    fullyParallel: true,
    forbidOnly: !!process.env.CI,
    // One retry locally to tell a real failure from a blip; two in CI.
    retries: process.env.CI ? 2 : 1,
    // The run recorder must stay last: it moves test-results/ contents in onEnd().
    reporter: [['list'], ['html', { open: 'never' }], [path.join(FRAMEWORK_ROOT, 'scripts', 'run-recorder.mjs')]],
    use: {
      baseURL,
      trace: profile.trace,
      video: profile.video,
      screenshot: 'only-on-failure',
      headless: profile.headless,
      launchOptions: { slowMo: knobs.slowMo, args: ['--start-maximized'] },
      channel: knobs.channel,
      // Prefer data-testid over CSS; ask the dev team to add them where an element has no accessible name.
      testIdAttribute: 'data-testid',
      // Pinned so date-boundary bugs reproduce regardless of whose laptop ran the test.
      timezoneId: process.env.QA_TIMEZONE || 'UTC',
      locale: 'en-US',
      // Shared QA environments can be slow under load. Generous but finite.
      actionTimeout: 15_000,
      navigationTimeout: 30_000,
    },
    projects: projectsFor(app, personas, layers, profile.headless),
  });
}

/**
 * Run profiles (QA_PROFILE, set by the npm scripts):
 *   watch    headed, traces on, slow motion. "I want to see what it's doing."
 *   standard headless, traces on, video on failure. The default.
 *   fast     headless, traces only on failure. Big sweeps and CI.
 */
const RUN_PROFILES = {
  watch: { trace: 'on', video: 'off', headless: false },
  standard: { trace: 'on', video: 'retain-on-failure', headless: true },
  fast: { trace: 'retain-on-failure', video: 'off', headless: true },
} as const;

function projectsFor(app: InstanceType<typeof AppContext>, personas: PersonaStatus, layers: readonly TestLayer[], headless: boolean): Project[] {
  const credentialed = personas.credentialed().map((p) => p.name);
  const sessions = [...credentialed, ...personas.registeredAdhocSlots()];
  const authDir = app.authDir(process.env.TEST_ENV!);
  const projects: Project[] = [];

  // Logs in each credential persona and saves its session. Always headed, so a human can type an
  // OTP in manual mode. Registered only when a persona can log in.
  if (credentialed.length) {
    projects.push({
      name: 'setup',
      testMatch: /auth\.setup\.ts$/,
      use: { ...TestLayer.browserUse(false), headless: false },
    });
  }

  for (const layer of layers) {
    if (!app.personas.length && !app.adhocSlots.length) {
      projects.push(layer.project(layer.name, {}, headless));
      continue;
    }
    for (const session of sessions) {
      const storageState = path.join(authDir, `${session}.json`);
      const dependencies = credentialed.includes(session) ? ['setup'] : [];
      projects.push(layer.project(`${layer.name}:${session}`, { storageState, dependencies }, headless));
    }
  }
  return projects;
}

/**
 * Windows: the working directory must use the same drive-letter case as the framework's files,
 * or Node loads @playwright/test twice and Playwright fails with "did not expect test.describe()
 * to be called here". `void test` (every app npm script) aligns them; a direct `npx playwright
 * test` from a differently-cased path can't, so it stops here with the fix instead.
 */
function assertOneDriveCase(): void {
  if (process.platform !== 'win32') return;
  const cwdDrive = process.cwd().slice(0, 2);
  const frameworkDrive = FRAMEWORK_ROOT.slice(0, 2);
  if (cwdDrive !== frameworkDrive && cwdDrive.toLowerCase() === frameworkDrive.toLowerCase()) {
    throw new VoidConfigError(
      `The working directory is on ${cwdDrive} but the framework resolves to ${frameworkDrive}. Run tests through the app's npm scripts ` +
        `(npm run test -w apps/<app>, which use \`void test\`), or cd into ${frameworkDrive}${process.cwd().slice(2)} first.`
    );
  }
}

class VoidConfigError extends VoidError {
  constructor(message: string) {
    super(message);
  }
}

/** The app's own logger.config.ts when it has one, else the framework's shared one. */
function loggerConfigFor(root: string): string {
  const own = path.join(root, 'logger.config.ts');
  return fs.existsSync(own) ? own : path.join(FRAMEWORK_ROOT, 'logger.config.ts');
}

/** Playwright evaluates the config in every worker; bootstrap lines print in the main process only. */
function logOnce(log: () => void): void {
  if (isMainProcess) log();
}
