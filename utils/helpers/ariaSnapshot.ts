import { test, type Locator } from '@playwright/test';
import * as fs from 'node:fs';
import { info } from '@void.01/advanced-logger';

// Env vars whose values must never land in a snapshot: persona passwords, client secrets, API
// keys (an API-key field is often plain text, so the DOM check below alone misses it).
const SECRET_ENV_NAME = /PASSWORD|SECRET|_KEY|TOKEN/i;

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
 * ariaSnapshot() prints textbox values as they are, password fields included, so values of
 * password inputs in the region and of secret-named env vars are replaced with **** first.
 *
 * Temporary by design: remove the call once the page object exists.
 *
 *   await saveAriaSnapshot(page.getByRole('dialog'), 'edit-user');
 */
export async function saveAriaSnapshot(region: Locator, name: string): Promise<string> {
  const testInfo = test.info();
  // Under 4 chars an env "secret" is more likely a flag like "true" than a credential. A real
  // password field is masked at any length: a short or half-typed password is still one, even
  // though masking it also blanks that string wherever else it appears in the snapshot.
  const envSecrets = Object.entries(process.env)
    .filter(([key, value]) => SECRET_ENV_NAME.test(key) && (value ?? '').length >= 4)
    .map(([, value]) => value as string);
  const passwordValues = await region
    .locator('input[type="password"]')
    .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));

  // Each secret as written raw and as escaped inside a quoted YAML string (a " or \ in it gets
  // a backslash). Longest first, so a shorter secret can't mask part of a longer one and leave
  // the rest of it in the file.
  const forms = new Set<string>();
  for (const secret of [...envSecrets, ...passwordValues].filter(Boolean)) {
    forms.add(secret);
    forms.add(JSON.stringify(secret).slice(1, -1));
  }
  let yaml = await region.ariaSnapshot();
  for (const form of [...forms].sort((a, b) => b.length - a.length)) {
    yaml = yaml.split(form).join('****');
  }

  const file = testInfo.outputPath(`aria-${name}.yml`);
  fs.writeFileSync(file, yaml);
  await testInfo.attach(`aria-${name}`, { path: file, contentType: 'text/yaml' });
  info.log(`[aria] ${name} -> ${file}`);
  return file;
}
