import { test as setup } from '@playwright/test';
import * as fs from 'fs';
import * as path from 'path';
import { info } from '@void.01/advanced-logger';
import { TEST_ENV } from '../scripts/env.cjs';
import { CREDENTIAL_ROLES } from '../scripts/personas.cjs';
import { LoginPage } from '../pages/appPages/LoginPage';
import { loginWithCredentials, otpMode } from '../utils/auth/login';

/**
 * Logs in each persona that has credentials in env/.env.<TEST_ENV> and saves the browser
 * session to playwright/.auth/<TEST_ENV>/<persona>.json. Always logs in fresh and overwrites
 * the saved session.
 *
 * Personas with no credentials are skipped, not failed, so you can start with one account
 * and add the rest later without touching this file.
 */

// Resolve the OTP mode up front (only when the app has an OTP gate), so a bad setting fails
// here, before any persona attempts a login, and the [otp] line prints once.
if (LoginPage.otpUrlPattern()) otpMode();

const AUTH_DIR = path.join(__dirname, '..', 'playwright', '.auth', TEST_ENV);

const all = (CREDENTIAL_ROLES as Array<{ name: string; emailVar: string; passwordVar: string }>).map((role) => ({
  name: role.name,
  email: process.env[role.emailVar],
  password: process.env[role.passwordVar],
}));
const configured = all.filter((p) => p.email && p.password);
const skipped = all.filter((p) => !p.email || !p.password).map((p) => p.name);

if (configured.length === 0) {
  throw new Error(
    `No persona credentials found in env/.env.${TEST_ENV}. Fill at least one QA_<ROLE>_EMAIL / QA_<ROLE>_PASSWORD pair (see references/setup.md).`
  );
}
if (skipped.length) {
  info.log(`[auth] Configured: ${configured.map((p) => p.name).join(', ')}`);
  info.log(`[auth] Skipped (no credentials): ${skipped.join(', ')}`);
}

fs.mkdirSync(AUTH_DIR, { recursive: true });

for (const persona of configured) {
  setup(`authenticate as ${persona.name}`, async ({ page }) => {
    await loginWithCredentials(
      page,
      { email: persona.email!, password: persona.password! },
      { logTag: `[auth] ${persona.name}`, setTimeout: (ms) => setup.setTimeout(ms) }
    );
    await page.context().storageState({ path: path.join(AUTH_DIR, `${persona.name}.json`) });
  });
}
