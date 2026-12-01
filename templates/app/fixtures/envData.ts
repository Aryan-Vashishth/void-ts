import { requireEnv } from '@void-ts/web-automation/fixtures/envData';

/**
 * This app's per-environment test data: one named accessor per key, so specs read as intent.
 * Values live in env/.env.<TEST_ENV>; a new key goes into every env/env.*.example in the same
 * change. Call accessors inside a test, not at module load.
 */
export const envData = {
  /** A record every QA account can see, used by read-only checks. Example; rename for your app. */
  sampleSearchTerm: (): string => requireEnv('QA_SAMPLE_SEARCH_TERM'),
};
