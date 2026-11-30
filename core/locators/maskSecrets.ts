import type { Locator } from '@playwright/test';

/**
 * Secret masking for anything that writes an ARIA snapshot to disk (saveAriaSnapshot, locator
 * discovery reports). ariaSnapshot() prints textbox values as they are, password fields
 * included, so every writer must go through here; nothing should persist a raw snapshot.
 */

// Env vars whose values must never be written out: persona passwords, client secrets, API keys
// (an API-key field is often plain text, so the DOM password check alone misses it).
const SECRET_ENV_NAME = /PASSWORD|SECRET|_KEY|TOKEN/i;

/**
 * Values of secret-named env vars. Under 4 chars an env "secret" is more likely a flag like
 * "true" than a credential, so those are skipped.
 */
export function secretEnvValues(env: NodeJS.ProcessEnv = process.env): string[] {
  return Object.entries(env)
    .filter(([key, value]) => SECRET_ENV_NAME.test(key) && (value ?? '').length >= 4)
    .map(([, value]) => value as string);
}

/**
 * Replaces each secret with ****, both as written raw and as escaped inside a quoted YAML
 * string (a " or \ in it gets a backslash). Longest first, so a shorter secret can't mask part
 * of a longer one and leave the rest of it in the text.
 */
export function maskSecrets(text: string, secrets: readonly string[]): string {
  const forms = new Set<string>();
  for (const secret of secrets.filter(Boolean)) {
    forms.add(secret);
    forms.add(JSON.stringify(secret).slice(1, -1));
  }
  let out = text;
  for (const form of [...forms].sort((a, b) => b.length - a.length)) {
    out = out.split(form).join('****');
  }
  return out;
}

/**
 * The region's ARIA snapshot, raw and masked. Use `raw` only in memory (parsing, matching) and
 * `masked` for anything written to a file, a report or a log.
 *
 * A password field is masked at any length: a short or half-typed password is still one, even
 * though masking it also blanks that string wherever else it appears in the snapshot.
 */
export async function readAriaSnapshot(region: Locator): Promise<{ raw: string; masked: string }> {
  const passwordValues = await region
    .locator('input[type="password"]')
    .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));
  const raw = await region.ariaSnapshot();
  return { raw, masked: maskSecrets(raw, [...secretEnvValues(), ...passwordValues]) };
}
