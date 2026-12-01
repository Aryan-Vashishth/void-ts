import { requireEnv } from '@void-ts/web-automation/fixtures/envData';

/** SauceDemo's per-environment data (env/.env.<TEST_ENV>), as named accessors. */
export const envData = {
  /** The demo account that can shop normally. */
  standardUser: (): { username: string; password: string } => ({
    username: requireEnv('SAUCE_STANDARD_USER'),
    password: requireEnv('SAUCE_PASSWORD'),
  }),
};
