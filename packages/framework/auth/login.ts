import { expect, type Page } from '@playwright/test';
import { info, warn } from '@void.01/advanced-logger';
import { resolveOtpMode } from '../core/app/environment.cjs';
import { otpUrlPattern, type LoginForm } from './LoginForm';
import { getVerificationCode } from './otp/otpFetcher';

/**
 * Direct sign-in through the app's login form, including an optional one-time-code gate.
 * Used by defineAuthSetup (auth/defineAuthSetup.ts), which then saves the session per persona. Any test that needs
 * a fresh login of its own (rather than a saved session) can call this too.
 *
 * Deliberately does not assert where the browser lands afterwards: many apps route a user to
 * different pages depending on role, preferences or SSO. Leaving the login (and OTP) pages is
 * what proves authentication worked. Specs navigate explicitly to the route under test.
 */

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface LoginOptions {
  /** Prefix for this flow's log lines, e.g. "[auth] admin". */
  logTag: string;
  /** Raises the caller's timeout for the phases that can run long (OTP polling, a human typing a code). */
  setTimeout?: (ms: number) => void;
}

let cachedOtpMode: string | undefined;


/**
 * 'auto' or 'manual', resolved once per process. Lazy so that importing this file never runs
 * the OTP check; defineAuthSetup calls it at load on purpose, to fail fast.
 */
export function otpMode(): string {
  if (cachedOtpMode === undefined) {
    const resolved = resolveOtpMode();
    cachedOtpMode = resolved.mode;
    info.log(`[otp] mode=${resolved.mode} (${resolved.reason})`);
  }
  return cachedOtpMode;
}

export async function loginWithCredentials(page: Page, login: LoginForm, creds: LoginCredentials, opts: LoginOptions): Promise<void> {
  const raiseTimeout = opts.setTimeout ?? (() => undefined);
  const otpPattern = otpUrlPattern();
  const mode = otpPattern ? otpMode() : 'none';

  // The default 30 s test budget is less than a slow login legitimately needs.
  raiseTimeout(120_000);

  await login.open();
  // Anchors the OTP freshness check: a code sent before this moment is never used.
  const submittedAt = new Date();
  await login.signIn(creds.email, creds.password);

  const loginPath = new RegExp(`^${escapeRegex(login.loginPath)}/?$`, 'i');
  await page.waitForURL((url) => !loginPath.test(url.pathname), { timeout: 30_000 });

  if (otpPattern && otpPattern.test(page.url())) {
    let autoError: Error | undefined;
    if (mode === 'auto') {
      raiseTimeout(10 * 60_000);
      info.log(`${opts.logTag}: one-time code required, fetching it automatically`);
      try {
        await submitOtpAutomatically(page, login, otpPattern, creds.email, submittedAt);
      } catch (err) {
        autoError = err instanceof Error ? err : new Error(String(err));
        warn.fallback(`${opts.logTag}: automatic OTP failed`, { reason: autoError.message });
      }
    }
    if (mode === 'manual' || autoError) {
      // CI has no human to click Resume: page.pause() would hang until the job times out.
      if (process.env.CI) {
        throw new Error(
          `${opts.logTag}: OTP gate hit and ${autoError ? `automatic retrieval failed (${autoError.message})` : 'OTP mode is manual'}; cannot pause in CI.`
        );
      }
      raiseTimeout(20 * 60_000);
      info.log(`${opts.logTag}: enter the one-time code in the browser, submit it, then click Resume in the Inspector.`);
      await page.pause();
    }
  }

  await expect(page).not.toHaveURL(loginPath, { timeout: 30_000 });
  if (otpPattern) await expect(page).not.toHaveURL(otpPattern, { timeout: 30_000 });
}

/** Fetches and submits the code, retrying once with a different code if the first is rejected. */
async function submitOtpAutomatically(
  page: Page,
  login: LoginForm,
  otpPattern: RegExp,
  email: string,
  sentAfter: Date
): Promise<void> {
  const tried = new Set<string>();
  for (let attempt = 1; attempt <= 2; attempt++) {
    const code = await getVerificationCode({ email, sentAfter, excludeCodes: tried });
    if (!code) throw new Error(`no one-time code received for ${email}`);
    tried.add(code);
    await login.submitOtp(code);
    const left = page.waitForURL((url) => !otpPattern.test(url.href), { timeout: 30_000 }).then(() => 'left' as const);
    const rejected = login.otpError.waitFor({ state: 'visible', timeout: 30_000 }).then(() => 'rejected' as const);
    left.catch(() => undefined);
    rejected.catch(() => undefined);
    const outcome = await Promise.race([left, rejected]).catch(() => 'timeout' as const);
    if (outcome === 'left') return;
  }
  throw new Error('one-time code rejected twice (or no outcome within 30 s)');
}

function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
