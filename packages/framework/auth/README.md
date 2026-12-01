# auth/

Signing personas in and saving their sessions, shared by every app. The app supplies only its
sign-in screen.

| File | What it is |
|---|---|
| `LoginForm.ts` | The interface an app's `LoginPage` implements (`open`, `signIn`, `submitOtp`, `loginPath`, `otpError`) |
| `defineAuthSetup.ts` | An app's `tests/auth.setup.ts`: `defineAuthSetup((page) => new LoginPage(page))` |
| `login.ts` | The flow: sign in, handle the one-time-code gate (auto or manual), prove the session |
| `otp/` | Fetching one-time codes for automatic OTP (`OTP_MODE=auto`) |

Sessions are saved to `<app>/playwright/.auth/<TEST_ENV>/<persona>.json`.
