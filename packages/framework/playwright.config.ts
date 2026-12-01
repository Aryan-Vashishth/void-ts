import { defineConfig } from '@playwright/test';

/**
 * The framework's own tests: offline unit tests (tests/unit/), no browser, no app, no env file
 * (docs/decisions/0010). Apps have their own configs (defineAppConfig); this one never loads an
 * app. Run with `npm run test:unit` from the repository root.
 */
export default defineConfig({
  testDir: './tests/unit',
  globalSetup: './global-setup.ts',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: 0,
  reporter: [['list']],
  projects: [{ name: 'unit' }],
});
