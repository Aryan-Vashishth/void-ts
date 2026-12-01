/**
 * Scrubs secret values out of an app's run artifacts before CI uploads them: traces and error
 * contexts record the literal value of every fill(), sign-in passwords included.
 *
 *   node frameworks/web-automation/scripts/redact-artifacts.mjs apps/<app>
 *
 * Secrets: every value, in the app's env files (env/.env.* and env/secrets.env) and in this
 * process's environment, whose key looks secret (secretForms.mjs SECRET_NAME), in every form
 * it can take in a file (raw, JSON-escaped). Read from the files themselves, so a persona or key
 * the workflow never named is still covered.
 *
 * Scrubbed: text files and the text entries of trace zips under playwright-report/,
 * test-results/, test-results-archive/ and docs/runs/. Fails closed: an unreadable zip exits
 * non-zero, and the workflow uploads nothing.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import dotenv from 'dotenv';
import { info } from '@void.01/advanced-logger';
import { redactionList, secretEnvValues } from './secretForms.mjs';
import { redactZipTextEntries } from './zipTraceRedact.mjs';

const ARTIFACT_DIRS = ['playwright-report', 'test-results', 'test-results-archive', path.join('docs', 'runs')];
const TEXT_FILE = /\.(md|txt|json|jsonl|log|html|yml|trace|network|stacks)$/i;
const MASK = '***REDACTED***';

class ArtifactRedactor {
  constructor(appDir) {
    this.appDir = path.resolve(appDir);
    this.secrets = redactionList([...secretEnvValues(), ...secretEnvValues(this.envFileValues())]);
    this.files = 0;
  }

  /** Every key=value of the app's env files with real values (templates are *.example, skipped). */
  envFileValues() {
    const envDir = path.join(this.appDir, 'env');
    if (!fs.existsSync(envDir)) return {};
    const files = fs.readdirSync(envDir).filter((f) => f.startsWith('.env.') || f === 'secrets.env');
    return Object.assign({}, ...files.map((f) => dotenv.parse(fs.readFileSync(path.join(envDir, f)))));
  }

  run() {
    for (const dir of ARTIFACT_DIRS) this.walk(path.join(this.appDir, dir));
    info.success('[redact] artifacts scrubbed', { app: path.basename(this.appDir), maskedValues: this.secrets.length, files: this.files });
  }

  walk(dir) {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) this.walk(full);
      else if (entry.name.endsWith('.zip')) this.redactZip(full);
      else if (TEXT_FILE.test(entry.name)) this.redactText(full);
    }
  }

  redactZip(file) {
    redactZipTextEntries(file, { isTextEntry: (name) => TEXT_FILE.test(name) || name.startsWith('resources/'), secrets: this.secrets, strict: true });
    this.files++;
  }

  redactText(file) {
    let text = fs.readFileSync(file, 'utf8');
    for (const secret of this.secrets) text = text.split(secret).join(MASK);
    fs.writeFileSync(file, text);
    this.files++;
  }
}

const appDir = process.argv[2];
if (!appDir || !fs.existsSync(path.join(appDir, 'app.config.cjs'))) {
  process.stderr.write('usage: node frameworks/web-automation/scripts/redact-artifacts.mjs apps/<app>\n');
  process.exit(1);
}
new ArtifactRedactor(appDir).run();
