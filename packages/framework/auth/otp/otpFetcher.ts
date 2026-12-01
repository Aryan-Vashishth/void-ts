import { debug } from '@void.01/advanced-logger';

/**
 * Fetches a one-time sign-in code for automatic OTP (OTP_MODE=auto, see core/app/environment.cjs).
 *
 * Ships one provider, Mailsac (https://mailsac.com): point your test accounts' email at a
 * Mailsac address or custom domain, put MAILSAC_API_KEY in env/secrets.env, and the code is
 * read from the newest message to that address. For another source (Gmail API, MS Graph, an
 * SMS service, a TOTP secret), add a provider here and its keys to OTP_AUTO_KEYS in
 * core/app/environment.cjs.
 *
 * OTP_CODE_PATTERN (optional, env) is a regex whose first group is the code; the default looks
 * for a 6-digit number near "code", then any 6-digit number.
 */
export interface OtpRequest {
  /** The address the code was sent to. */
  email: string;
  /** Ignore messages received before this moment (taken just before the login submit). */
  sentAfter: Date;
  /** Codes already tried and rejected, so a retry looks for a different one. */
  excludeCodes?: Set<string>;
}

const POLL_INTERVAL_MS = 10_000;
const MAX_POLLS = 18; // about 3 minutes

export async function getVerificationCode(req: OtpRequest): Promise<string | null> {
  const apiKey = process.env.MAILSAC_API_KEY;
  if (!apiKey) throw new Error('MAILSAC_API_KEY is not set (env/secrets.env), required for automatic OTP.');
  for (let attempt = 1; attempt <= MAX_POLLS; attempt++) {
    const code = await newestMailsacCode(req, apiKey);
    if (code) return code;
    debug.wait('OTP not received yet', { attempt, of: MAX_POLLS });
    if (attempt < MAX_POLLS) await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
  }
  return null;
}

export function extractCode(body: string): string | null {
  const custom = process.env.OTP_CODE_PATTERN?.trim();
  if (custom) return new RegExp(custom, 'is').exec(body)?.[1] ?? null;
  const scoped = /code.*?(\b\d{6}\b)/is.exec(body);
  if (scoped) return scoped[1];
  return /\b\d{6}\b/.exec(body)?.[0] ?? null;
}

interface MailsacMessage {
  _id: string;
  received?: string;
}

async function mailsac(pathname: string, apiKey: string): Promise<Response> {
  const res = await fetch(`https://mailsac.com/api${pathname}`, { headers: { 'Mailsac-Key': apiKey } });
  // These will never succeed by polling again: fail now with the reason.
  if (res.status === 401 || res.status === 403 || res.status === 429) {
    throw new Error(`Mailsac API request failed: ${res.status}`);
  }
  return res;
}

async function newestMailsacCode(req: OtpRequest, apiKey: string): Promise<string | null> {
  const address = encodeURIComponent(req.email);
  const res = await mailsac(`/addresses/${address}/messages`, apiKey);
  if (!res.ok) return null;
  const messages = ((await res.json()) as MailsacMessage[])
    .filter((m) => m.received && Date.parse(m.received) > req.sentAfter.getTime())
    .sort((a, b) => Date.parse(b.received!) - Date.parse(a.received!));
  for (const message of messages) {
    const text = await mailsac(`/text/${address}/${message._id}`, apiKey);
    if (!text.ok) continue;
    const code = extractCode(await text.text());
    if (code && !req.excludeCodes?.has(code)) return code;
  }
  return null;
}
