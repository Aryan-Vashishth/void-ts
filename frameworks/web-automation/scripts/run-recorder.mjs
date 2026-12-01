/**
 * Playwright reporter that writes <app>/docs/runs/<ISO-timestamp>.json after every
 * `npx playwright test` invocation. Local runs leave no other trace, so these records are
 * the pass/fail/flaky history the dashboard and `npm run check` read.
 *
 * Also archives test-results/ for a failed or flaky run into
 * test-results-archive/<same-timestamp>/. Playwright clears test-results/ on every
 * invocation, so without this a trace from an earlier failure is gone the moment the next
 * run starts. Passing runs are not archived; there's nothing worth keeping a trace of.
 *
 * IMPORTANT: this must stay the last reporter in playwright.config.ts's `reporter:` array
 * (see the comment there): it moves test-results/ contents in onEnd(), so any reporter
 * listed after it would find its attachments already gone.
 *
 * Pure Node, no shell involved, so it behaves identically on macOS and Windows. Colons
 * are stripped from the filename because Windows filenames can't contain one.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { execFileSync } from 'node:child_process';
import { info, warn } from '@void.01/advanced-logger';
import { AppContext } from '../core/app/AppContext.cjs';
import { Environment, resolveRunKnobs } from '../core/app/environment.cjs';
import { PersonaStatus } from '../core/app/personas.cjs';
import { redactZipTextEntries } from './zipTraceRedact.mjs';
import { redactionList, secretEnvValues } from './secretForms.mjs';

// Everything is per app: the reporter runs in the main process after defineAppConfig named it.
const APP = AppContext.current();
const ENVIRONMENT = Environment.current();
const TEST_ENV = ENVIRONMENT.testEnv;
const TEST_ENV_SOURCE = ENVIRONMENT.source;
const RUNS_DIR = APP.runsDir;
// Per-run checkpoints (git-ignored); see onTestEnd and salvageCheckpoints.
const IN_PROGRESS_DIR = APP.inProgressDir;
const DEFAULT_OUTPUT_DIR = APP.resultsDir;
const ARCHIVE_DIR = APP.archiveDir;
const MAX_ARCHIVED_RUNS = 20;
// Playwright's ARIA snapshot captures a filled password <input>'s literal value, type="password"
// notwithstanding, so a login-failure error-context.md can carry a real persona password in plain
// text. Every env var whose name looks secret (*_PASSWORD, *_SECRET, *_API_KEY, *_TOKEN,
// *_PRIVATE_KEY: see secretForms.mjs) is redacted, whatever the env loader loaded, so a key a
// project adds is covered without being listed here. This explicit list only adds names that
// must be redacted even if they stop matching that pattern (a persona's renamed password var).
const SECRET_ENV_VARS = [
  ...APP.personas.map((role) => role.passwordVar),
  'MAILSAC_API_KEY',
];
// Exact shape of the safeStamp below: colons replaced with hyphens, the millisecond dot
// and trailing Z untouched (e.g. 2026-10-05T11-34-56.789Z).
const STAMP_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z$/;
// The paths whose contents decide what a run tested. A record's `uncommitted` lists changes
// under these only: an edited doc or a new docs/runs record doesn't change what ran.
// What a run of this app tested: the app itself and the framework, never another app
// (repo-relative, for git).
const CODE_PATHS = [
  APP.display(APP.root), 'frameworks/web-automation', 'tsconfig.json',
  // package-lock.json too: a lockfile-only bump changes what npm ci installs.
  'package.json', 'package-lock.json',
];

/**
 * The code a run tested: HEAD, plus every uncommitted (or untracked) path under CODE_PATHS, each
 * with the blob hash of the content that ran.
 * Taken in onBegin, so a commit made while tests are running doesn't change it. Both values
 * are null when git isn't available (no repo, no git on PATH): the record says "unknown"
 * rather than guessing. execFileSync runs git directly, with no shell, like the rest of this
 * reporter.
 */
function gitState(cwd) {
  try {
    const git = (args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    const commit = git(['rev-parse', 'HEAD']).trim();
    // -z: NUL-separated, paths unquoted. A rename or copy entry is followed by its old path,
    // which is skipped.
    const entries = git(['status', '--porcelain=v1', '-z', '--untracked-files=all', '--', ...CODE_PATHS]).split('\0');
    const paths = [];
    for (let i = 0; i < entries.length; i++) {
      const entry = entries[i];
      if (entry.length < 4) continue;
      paths.push(entry.slice(3));
      if (/[RC]/.test(entry.slice(0, 2))) i++;
    }
    paths.sort();
    // Each path's content as git would store it (hash-object applies the same filters a commit
    // does), so a checker can tell whether the commit that followed holds exactly what ran.
    // null when the path was deleted.
    const present = paths.filter((p) => fs.existsSync(path.join(cwd, p)));
    const blobs = present.length ? git(['hash-object', '--', ...present]).trim().split(/\r?\n/) : [];
    const blobOf = new Map(present.map((p, i) => [p, blobs[i]]));
    return { commit, uncommitted: paths.map((p) => ({ path: p, blob: blobOf.get(p) ?? null })) };
  } catch {
    return { commit: null, uncommitted: null };
  }
}

function projectNameOf(test) {
  let suite = test.parent;
  while (suite) {
    const project = typeof suite.project === 'function' ? suite.project() : undefined;
    if (project) return project.name;
    suite = suite.parent;
  }
  return 'unknown';
}

// Deletes everything beyond the most recent MAX_ARCHIVED_RUNS stamp-shaped folders.
// Anything not matching the stamp format (a stray manually-created folder or file) is
// never touched, regardless of how many stamped folders exist.
function pruneArchive() {
  if (!fs.existsSync(ARCHIVE_DIR)) return;
  const stamped = fs
    .readdirSync(ARCHIVE_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && STAMP_PATTERN.test(entry.name))
    .map((entry) => entry.name)
    .sort();
  const excess = stamped.length - MAX_ARCHIVED_RUNS;
  for (let i = 0; i < excess; i++) {
    fs.rmSync(path.join(ARCHIVE_DIR, stamped[i]), { recursive: true, force: true });
  }
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// A trace.zip entry is worth scanning for secrets if it's one of Playwright's JSON-lines
// action/network/stack logs: the only entries inside a trace that record literal call
// parameters (e.g. a fill() call's typed value) as text. Everything else in a trace
// (snapshots, screenshots, fonts, scripts) is page/resource content, not suite-side input.
function isTraceTextEntry(filename) {
  // resources/<sha1>.* holds captured network bodies (a login POST's form body), not binary only.
  return /\.(trace|network|stacks)$|^resources\//.test(filename);
}

// Recursively strips any literal secret env value out of every error-context.md and
// trace.zip under dir. Archived copies persist for MAX_ARCHIVED_RUNS runs, so a credential
// one of these captured stays on disk long after the run that produced it.
// error-context.md is a DOM/ARIA snapshot, which captures a filled password <input>'s
// literal value regardless of type="password". trace.zip's .trace/.network/.stacks entries
// are JSON-lines text for the same reason: a traced fill() call records what was typed.
// Screenshots/video/fonts/scripts inside the same trace are genuinely binary and don't echo
// input values the same way, so they're left alone.
// The HTML report keeps its own copies of the same files under playwright-report/data/, renamed
// to <sha1>.md / <sha1>.zip, so `htmlReportCopies` widens the match for that folder.
function redactSecrets(dir, secrets, htmlReportCopies = false) {
  if (!secrets.length || !fs.existsSync(dir)) return;
  const isContext = (name) => name === 'error-context.md' || (htmlReportCopies && name.endsWith('.md'));
  const isTrace = (name) => name === 'trace.zip' || (htmlReportCopies && name.endsWith('.zip'));
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      redactSecrets(full, secrets, htmlReportCopies);
      continue;
    }
    if (isTrace(entry.name)) {
      try {
        redactZipTextEntries(full, { isTextEntry: isTraceTextEntry, secrets });
      } catch (err) {
        warn.log(`[archive] trace redaction failed for ${full} (${err.code || err.message})`);
      }
      continue;
    }
    if (!isContext(entry.name)) continue;
    try {
      let text = fs.readFileSync(full, 'utf8');
      let changed = false;
      for (const secret of secrets) {
        const pattern = new RegExp(escapeRegExp(secret), 'g');
        if (pattern.test(text)) {
          text = text.replace(pattern, '***REDACTED***');
          changed = true;
        }
      }
      if (changed) fs.writeFileSync(full, text);
    } catch (err) {
      warn.log(`[archive] redaction failed for ${full} (${err.code || err.message})`);
    }
  }
}

// Moves everything in outputDir (except .last-run.json, which --last-failed needs) into
// test-results-archive/<safeStamp>/. Never throws: a locked file (antivirus/indexing on
// Windows is the realistic case) is logged and left as-is, not retried or rolled back; the
// run's exit code and results are never affected either way.
function archiveTestResults(outputDir, safeStamp) {
  // The html reporter is listed before this one in playwright.config.ts and Playwright runs
  // reporters' onEnd in order, so the report's copies exist by now: redact them too.
  redactSecrets(
    path.join(APP.reportDir, 'data'),
    redactionList([...SECRET_ENV_VARS.map((name) => process.env[name]), ...secretEnvValues()]),
    true
  );
  if (!fs.existsSync(outputDir)) return;

  const archiveDest = path.join(ARCHIVE_DIR, safeStamp);
  let moved = 0;
  let total = 0;
  try {
    const entries = fs.readdirSync(outputDir).filter((name) => name !== '.last-run.json');
    total = entries.length;
    if (total > 0) {
      fs.mkdirSync(archiveDest, { recursive: true });
      for (const name of entries) {
        fs.renameSync(path.join(outputDir, name), path.join(archiveDest, name));
        moved++;
      }
      redactSecrets(archiveDest, redactionList([...SECRET_ENV_VARS.map((name) => process.env[name]), ...secretEnvValues()]));
      // Matches the [env]/[personas]/[secrets]/[otp] style: every other piece of this
      // system announces its outcome once per run; silence on the success path here would
      // leave finding this run's archived artifacts to manual filesystem digging.
      info.log(`[archive] moved ${moved} entries to test-results-archive/${safeStamp}`);
    }
  } catch (err) {
    // A partial move leaves archiveDest holding fewer than `total` entries, but it still
    // counts toward the retention cap below as if it were complete; this line is the only
    // signal that it isn't.
    warn.log(`[archive] incomplete (${err.code || err.message}): moved ${moved} of ${total} entries`);
  }

  try {
    pruneArchive();
  } catch (err) {
    warn.log(`[archive] prune failed (${err.code || err.message})`);
  }
}

// A full run: one started with QA_FULL_RUN=1 (the scheduled CI run sets it) and nothing on the command
// line that narrows it. The same command with `--grep X` appended is a re-run of a few tests, not a
// whole-suite result, so any filter (a file or title filter, --grep, --last-failed, a shard) clears the flag.
// The reporter runs in the main Playwright process, so process.argv is the real command line.
const VALUE_FLAGS = new Set(['-c', '--config', '-j', '--workers', '--project', '--retries', '--reporter', '--timeout',
  '--repeat-each', '--max-failures', '--output', '--global-timeout', '--trace', '--tsconfig', '--ui-host', '--ui-port']);
const NARROWING_FLAGS = /^(-g|--grep|--grep-invert|--last-failed|--only-changed|--shard|--test-list|--test-list-invert)(=|$)/;

export function narrowingArgs(argv) {
  const testAt = argv.indexOf('test');
  const args = testAt >= 0 ? argv.slice(testAt + 1) : [];
  const found = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (NARROWING_FLAGS.test(a)) {
      const takesValue = !a.includes('=') && !/^--(last-failed|only-changed)$/.test(a);
      found.push(takesValue && args[i + 1] !== undefined ? `${a} ${args[++i]}` : a);
      continue;
    }
    if (VALUE_FLAGS.has(a)) { i++; continue; }
    if (!a.startsWith('-')) found.push(a);
  }
  return found;
}

function isFullRun() {
  if (process.env.QA_FULL_RUN !== '1') return false;
  const narrowed = narrowingArgs(process.argv);
  if (narrowed.length) {
    info.log(`[run-recorder] QA_FULL_RUN=1 but the run was narrowed (${narrowed.join(' ')}); not recorded as a full run`);
    return false;
  }
  return true;
}

// The host the run actually targeted, from the resolved config (playwright.config.ts sets use.baseURL
// from BASE_URL). TEST_ENV alone can't tell two hosts apart when one env file is pointed at a
// different deployment for a while. Hostname only: no scheme, path, query or credentials.
export function baseHostOf(config) {
  const url = config.projects?.find((p) => p.use?.baseURL)?.use.baseURL ?? process.env.BASE_URL;
  try { return url ? new URL(url).hostname : null; } catch { return null; }
}

function writeRecord(record) {
  fs.mkdirSync(RUNS_DIR, { recursive: true });
  const file = path.join(RUNS_DIR, `${record.timestamp.replace(/:/g, '-')}.json`);
  if (fs.existsSync(file)) return null;
  fs.writeFileSync(file, JSON.stringify(record, null, 2) + '\n');
  return file;
}

const pidAlive = (pid) => {
  try { process.kill(pid, 0); return true; } catch (err) { return err.code === 'EPERM'; }
};

// Checkpoints left by runs that died before onEnd become records (interrupted: true). A checkpoint whose
// process is still alive belongs to a run going on in another terminal and is left alone.
export function salvageCheckpoints() {
  if (!fs.existsSync(IN_PROGRESS_DIR)) return [];
  const saved = [];
  for (const name of fs.readdirSync(IN_PROGRESS_DIR).filter((f) => f.endsWith('.json'))) {
    const file = path.join(IN_PROGRESS_DIR, name);
    let data;
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { fs.rmSync(file, { force: true }); continue; }
    if (data.pid === process.pid || pidAlive(data.pid)) continue;
    const out = data.record ? writeRecord({ ...data.record, interrupted: true, fullRun: false }) : null;
    if (out) saved.push(out);
    fs.rmSync(file, { force: true });
  }
  for (const out of saved) {
    info.log(`[run-recorder] saved an earlier run that stopped before it finished: ${APP.display(out)}`);
  }
  return saved;
}

export default class RunRecorder {
  // VOID_RUN_RECORD=off: a run that only verifies a command (npm run commands) leaves no record,
  // checkpoint or archive. Nothing else about the run changes.
  disabled = process.env.VOID_RUN_RECORD === 'off';

  onBegin(config, suite) {
    if (this.disabled) return;
    try { salvageCheckpoints(); } catch (err) { warn.log(`[run-recorder] could not salvage checkpoints (${err.code || err.message})`); }
    this.checkpointPath = path.join(IN_PROGRESS_DIR, `${process.pid}.json`);
    this.baseHost = baseHostOf(config);
    this.fullRun = isFullRun();
    this.rootSuite = suite;
    this.startedAt = Date.now();
    this.outputDir = config.projects?.[0]?.outputDir || DEFAULT_OUTPUT_DIR;
    this.git = gitState(AppContext.repoRoot(APP.root));
  }

  // A checkpoint after every test, so a run killed before onEnd (terminal closed, stop button, a second
  // Ctrl+C) still leaves its results behind. The next run's onBegin turns it into a record.
  onTestEnd() {
    if (this.disabled) return;
    try {
      const record = this.buildRecord({ interrupted: true });
      if (!record) return;
      fs.mkdirSync(IN_PROGRESS_DIR, { recursive: true });
      fs.writeFileSync(this.checkpointPath, JSON.stringify({ pid: process.pid, record }) + '\n');
    } catch (err) {
      warn.log(`[run-recorder] checkpoint failed (${err.code || err.message})`);
    }
  }

  onEnd(result) {
    if (this.disabled) return;
    const record = this.buildRecord({ interrupted: result?.status === 'interrupted' });
    fs.rmSync(this.checkpointPath ?? '', { force: true });
    if (!record) return;
    writeRecord(record);
    this.afterRecord(record);
  }

  buildRecord({ interrupted }) {
    const tests = this.rootSuite ? this.rootSuite.allTests() : [];

    // `playwright test --list` (and similar dry runs) walks the same suite tree but never
    // attaches a result to any test, while a genuine run attaches one even to a skipped test.
    // Without this check, a dry run would write an all-"skipped" record indistinguishable
    // from a real one and corrupt the flaky-rate history.
    const executed = tests.filter((t) => t.results.length > 0);
    if (executed.length === 0) return null;

    const counts = { passed: 0, failed: 0, flaky: 0, skipped: 0 };
    const projects = new Set();
    const testRecords = [];

    for (const test of tests) {
      // 'expected' | 'unexpected' | 'flaky' | 'skipped'
      const outcome = test.outcome();
      const status = outcome === 'expected' ? 'passed' : outcome === 'unexpected' ? 'failed' : outcome;
      counts[status] = (counts[status] ?? 0) + 1;

      const project = projectNameOf(test);
      projects.add(project);

      const duration = test.results.reduce((sum, r) => sum + r.duration, 0);
      testRecords.push({
        name: test.titlePath().slice(2).join(' > '),
        status,
        duration,
        project,
      });
    }

    const { registered: registeredPersonas, skipped: skippedPersonas } = new PersonaStatus(APP, TEST_ENV).summary();

    // From scripts/env.cjs, the same resolver playwright.config.ts applies, so the record
    // says what the run actually did and the two can never drift apart.
    const { profile, browser, slowMo } = resolveRunKnobs();

    const record = {
      timestamp: new Date().toISOString(),
      commit: this.git?.commit ?? null,
      uncommitted: this.git?.uncommitted ?? null,
      profile,
      app: APP.name,
      testEnv: TEST_ENV,
      testEnvSource: TEST_ENV_SOURCE,
      baseHost: this.baseHost,
      browser,
      slowMo,
      personas: {
        registered: registeredPersonas,
        skipped: skippedPersonas.map((p) => p.name),
      },
      projects: [...projects].sort(),
      // A run that stopped early did not run the whole suite, whatever started it.
      fullRun: this.fullRun && !interrupted,
      interrupted,
      passed: counts.passed,
      failed: counts.failed,
      flaky: counts.flaky,
      skipped: counts.skipped,
      duration: Date.now() - this.startedAt,
      tests: testRecords,
    };

    // Nothing ran (e.g. every project filtered out): don't write an empty record.
    return testRecords.length === 0 ? null : record;
  }

  afterRecord(record) {
    // Only runs with something worth keeping a trace of: a passing run has nothing to
    // debug from later.
    if (record.failed > 0 || record.flaky > 0) {
      archiveTestResults(this.outputDir, record.timestamp.replace(/:/g, '-'));
    }
  }
}
