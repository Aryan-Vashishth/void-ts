import { error } from '@void.01/advanced-logger';

/**
 * Per-environment test data: shared records a test reads but cannot create itself (an
 * existing account, a seeded product, a feature-flagged tenant). Values live in
 * the app's env/.env.<TEST_ENV>, never in code, so the same spec runs against every environment.
 *
 * Rules:
 *  - Read through requireEnv, with no fallback value: a missing key must fail loudly, naming
 *    the key and the file, instead of quietly testing the wrong record.
 *  - Call it inside the test (or wrap it in a function), not at module load, so one missing key
 *    fails the tests that need it rather than collection of every spec.
 *  - A new key goes into EVERY env/env.*.example file in the same change (`npm run check`
 *    flags a key present in one and not another).
 *
 * Prefer data the test creates itself (utils/generators/fakerUtils.ts). Each app wraps its keys
 * in named accessors in its own fixtures/envData.ts, so specs read as intent, not key names.
 */
export function requireEnv(key: string): string {
  const value = process.env[key]?.trim();
  if (!value) {
    error.validation('Missing per-environment test data', { key, file: `env/.env.${process.env.TEST_ENV}` });
    throw new Error(
      `${key} is not set in env/.env.${process.env.TEST_ENV}. Add it there (and to every env/env.*.example).`
    );
  }
  return value;
}

