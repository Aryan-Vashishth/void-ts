import * as fs from 'node:fs';
import * as path from 'node:path';
import { test as setup, type Page } from '@playwright/test';
import { info } from '@void.01/advanced-logger';
import { AppContext } from '../core/app/AppContext.cjs';
import { Environment } from '../core/app/environment.cjs';
import { PersonaStatus } from '../core/app/personas.cjs';
import { loginWithCredentials, otpMode } from './login';
import { otpUrlPattern, type LoginForm } from './LoginForm';

/**
 * Declares the `setup` project's tests for the current app: one per persona with credentials,
 * each logging in fresh through the app's own sign-in screen and saving the session to
 * <app>/playwright/.auth/<TEST_ENV>/<persona>.json. An app's tests/auth.setup.ts is one line:
 *
 *   defineAuthSetup((page) => new LoginPage(page));
 *
 * Personas without credentials are skipped, not failed, so an app can start with one account.
 */
export function defineAuthSetup(createLoginForm: (page: Page) => LoginForm): void {
  const app = AppContext.current();
  const environment = Environment.current();
  // Resolved up front (only when the app has an OTP gate) so a bad setting fails before any login.
  if (otpUrlPattern()) otpMode();

  const personas = new PersonaStatus(app, environment.testEnv);
  const configured = personas.credentialed();
  if (!configured.length) {
    throw new Error(`No persona credentials in ${app.display(environment.envFile)}: fill at least one persona's email and password (app.config.cjs names the keys).`);
  }
  const skipped = personas.summary().skipped.map((p) => p.name);
  if (skipped.length) info.log(`[auth] ${app.name}: configured ${configured.map((p) => p.name).join(', ')}; skipped ${skipped.join(', ')}`);

  const authDir = app.authDir(environment.testEnv);
  fs.mkdirSync(authDir, { recursive: true });

  for (const persona of configured) {
    setup(`authenticate as ${persona.name}`, async ({ page }) => {
      await loginWithCredentials(
        page,
        createLoginForm(page),
        { email: persona.email!, password: persona.password! },
        { logTag: `[auth] ${persona.name}`, setTimeout: (ms) => setup.setTimeout(ms) }
      );
      await page.context().storageState({ path: path.join(authDir, `${persona.name}.json`) });
    });
  }
}
