import { test, type Locator } from '@playwright/test';
import * as fs from 'node:fs';
import { info } from '@void.01/advanced-logger';
import { readAriaSnapshot } from '../../core/locators/maskSecrets';

/**
 * Debug aid for finding locators on a screen that has no page object yet: saves the
 * accessibility snapshot of ONE region (a grid, a dialog, a form) and logs only its path.
 * A region's snapshot gives the roles and accessible names the role/label locators need,
 * at a fraction of the size of a screenshot or the full-page error-context.md.
 *
 * Written to the test's own output folder and attached to the HTML report. The console gets
 * the path, not the YAML: the logger cuts INFO lines at infoLogsCharLimit (500 chars, see
 * logger.config.ts), and region snapshots measured from about 300 chars (a small
 * dialog) to about 20,000 (a data table). Paths are under test-results/, which Playwright
 * clears at the start of every run; after a failed or flaky run run-recorder.mjs moves them
 * to test-results-archive/<stamp>/ (same relative path).
 *
 * Password values and secret-named env vars are masked (core/locators/maskSecrets.ts).
 *
 * Temporary by design: remove the call once the page object exists.
 *
 *   await saveAriaSnapshot(page.getByRole('dialog'), 'edit-user');
 */
export async function saveAriaSnapshot(region: Locator, name: string): Promise<string> {
  const testInfo = test.info();
  const { masked } = await readAriaSnapshot(region);
  const file = testInfo.outputPath(`aria-${name}.yml`);
  fs.writeFileSync(file, masked);
  await testInfo.attach(`aria-${name}`, { path: file, contentType: 'text/yaml' });
  info.log(`[aria] ${name} -> ${file}`);
  return file;
}
