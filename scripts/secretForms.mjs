/**
 * What counts as a secret and every form it can take in an artifact. Used by
 * scripts/run-recorder.mjs when it archives a failed run; any other redactor (a CI step that
 * scrubs uploads, say) should import it too, so the two cannot drift.
 */

/** An env var whose NAME looks secret: its value is redacted wherever it appears. */
export const SECRET_NAME = /PASSWORD|SECRET|API_KEY|TOKEN|PRIVATE_KEY/i;

/** Values shorter than this are skipped: a 3-character "secret" is more likely a flag, and would shred unrelated text. */
export const MIN_SECRET_LENGTH = 4;

const jsonEscaped = (s) => JSON.stringify(s).slice(1, -1);
const htmlEscaped = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const lowerHex = (s) => s.replace(/%[0-9A-F]{2}/g, (m) => m.toLowerCase());

function escapedForms(secret) {
  const form = new URLSearchParams({ k: secret }).toString().slice(2);
  const url = encodeURIComponent(secret);
  return [
    secret,
    jsonEscaped(secret),
    jsonEscaped(jsonEscaped(secret)),
    url,
    lowerHex(url),
    form,
    lowerHex(form),
    htmlEscaped(secret),
    htmlEscaped(secret).replace(/'/g, '&#39;'),
    htmlEscaped(secret).replace(/'/g, '&#x27;'),
  ];
}

/**
 * Every form a secret can take in an artifact: as typed, and escaped for JSON, URLs/forms and HTML.
 * Both the raw value and its trimmed form are expanded, because requireEnv trims before sign-in, so
 * the value a test typed is the trimmed one and its escaped forms differ from the raw value's.
 */
export function secretForms(secret) {
  return [secret, secret.trim()].flatMap(escapedForms);
}

/** Secret values to redact, expanded to every form, deduplicated, longest first so a secret that contains another is replaced whole. */
export function redactionList(values) {
  return values
    .filter((v) => v && v.trim().length >= MIN_SECRET_LENGTH)
    // A flag in a *_PASSWORD_* named var ("true") is not a credential, and would shred every "true" in the artifacts.
    .filter((v) => !/^(true|false|null|undefined)$/i.test(v.trim()))
    .flatMap(secretForms)
    .filter((v) => v && v.length >= MIN_SECRET_LENGTH)
    .filter((v, i, all) => all.indexOf(v) === i)
    .sort((a, b) => b.length - a.length);
}

/** Values of every process.env key whose name looks secret: whatever the env loader loaded, not a fixed list. */
export function secretEnvValues(env = process.env) {
  return Object.entries(env)
    .filter(([key]) => SECRET_NAME.test(key))
    .map(([, value]) => value ?? '');
}
