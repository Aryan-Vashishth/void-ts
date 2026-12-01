import type { Locator } from '@playwright/test';

/**
 * What the framework's login flow needs from an app's sign-in screen. Each app implements it
 * with its own page object (templates/app/pages/appPages/LoginPage.ts is the starting point),
 * so the flow (session saving, OTP retrieval, the manual pause) is shared and the selectors
 * stay with the app.
 */
export interface LoginForm {
  /** Route of the sign-in form, e.g. "/login". Leaving it proves the sign-in was accepted. */
  readonly loginPath: string;
  /** Any message the one-time-code screen shows for a wrong or expired code. */
  readonly otpError: Locator;
  /** Opens the sign-in form and waits until it can be filled. */
  open(): Promise<void>;
  signIn(username: string, password: string): Promise<void>;
  submitOtp(code: string): Promise<void>;
}

/** The one-time-code page's URL pattern from OTP_URL_PATTERN, or null when the app has no OTP gate. */
export function otpUrlPattern(): RegExp | null {
  const raw = process.env.OTP_URL_PATTERN?.trim();
  return raw ? new RegExp(raw, 'i') : null;
}
