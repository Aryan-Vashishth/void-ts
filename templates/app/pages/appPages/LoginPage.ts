import type { Locator, Page } from '@playwright/test';
import type { LoginForm } from '@void-ts/web-automation/auth/LoginForm';
import { BasePage } from '@void-ts/web-automation/pages/BasePage';
import { fillSecret } from '@void-ts/web-automation/core/runtime/PlaywrightHelper';

/**
 * The app's sign-in screen, and its optional one-time-code screen. ADAPT THIS FILE to your app:
 * the defaults below match most username/password forms by accessible name, but check them
 * with `npm run codegen` or saveAriaSnapshot (@void-ts/web-automation/utils/helpers/ariaSnapshot) and
 * record the result as `#### flow: login` in docs/nav-map/_auth.md. The framework's login flow
 * (session saving, OTP) drives it through the LoginForm interface.
 *
 * Settings, from env/.env.<TEST_ENV>:
 *   LOGIN_PATH        route of the sign-in form (default /login)
 *   OTP_URL_PATTERN   regex matching the one-time-code page's URL; unset means the app has no OTP gate
 */
export class LoginPage extends BasePage implements LoginForm {
  readonly loginPath = process.env.LOGIN_PATH || '/login';

  readonly username: Locator;
  readonly password: Locator;
  readonly submit: Locator;
  /** Optional overlays that can sit over the form (cookie banner). Dismissed when present. */
  readonly cookieAccept: Locator;

  readonly otpInput: Locator;
  readonly otpSubmit: Locator;
  /** Any message the OTP screen shows for a wrong or expired code. */
  readonly otpError: Locator;

  constructor(page: Page) {
    super(page);
    this.username = page.getByLabel(/user ?name|e-?mail/i).or(page.getByRole('textbox', { name: /user ?name|e-?mail/i })).first();
    this.password = page.getByLabel(/password/i).or(page.locator('input[type="password"]')).first();
    // Whitespace-tolerant: an icon inside the button often leaves a leading space in its name (" Login").
    this.submit = page
      .getByRole('button', { name: /^\s*(log ?in|sign ?in|continue)\s*$/i })
      .or(page.locator('button[type="submit"], input[type="submit"]'))
      .first();
    this.cookieAccept = page.getByRole('button', { name: /^(accept|accept all|i agree)$/i }).first();

    this.otpInput = page.getByLabel(/code|one-time|otp/i).or(page.getByRole('textbox', { name: /code/i })).first();
    this.otpSubmit = page.getByRole('button', { name: /^(verify|submit|continue)$/i }).first();
    this.otpError = page.getByText(/invalid|incorrect|expired/i).first();
  }

  async open(): Promise<void> {
    // domcontentloaded, not load: analytics and captcha scripts can hold `load` back well past
    // the navigation timeout, and the form is all this flow needs.
    await this.ui.navigate(this.loginPath, { waitUntil: 'domcontentloaded', timeout: 60_000 });
    await this.username.waitFor({ timeout: 60_000 });
    if (await this.cookieAccept.isVisible().catch(() => false)) {
      await this.ui.click(this.cookieAccept, { label: 'cookie banner accept' });
    }
  }

  async signIn(username: string, password: string): Promise<void> {
    await this.ui.fill(this.username, username, { label: 'username' });
    await this.ui.fill(this.password, password, { label: 'password' });
    await this.ui.click(this.submit, { label: 'sign in' });
  }

  async submitOtp(code: string): Promise<void> {
    // fillSecret: a plain fill() would put the code in the HTML report's step title and the trace.
    await fillSecret(this.otpInput, code);
    await this.ui.click(this.otpSubmit, { label: 'verify code' });
  }
}
