/**
 * `npm run check`: the mechanical half of the pre-PR self-review (see the qa-playwright skill).
 * Compares the branch's committed state with where it left main and reports what reviewers keep
 * finding by hand: env keys missing from an example file, run records nobody cites (or cited and
 * not committed), a newest run that predates later changes to the code it ran, nav-map flows lost
 * in a merge, ticket-named specs, coverage records that don't add up, run records from production,
 * and environment hosts or URLs hard-coded in code.
 *
 *   npm run check                         # against origin/main, PR body from `gh` if a PR exists
 *   npm run check -- --body draft.md      # check citations against a PR body not yet posted
 *   npm run check -- --base origin/main --no-gh
 *   npm run check -- --uses tests/x.spec.ts   # print what the checker thinks a spec depends on
 *
 * ERROR lines are what a reviewer would block on; the exit code is 1 when there are any.
 * WARN lines need a look but can be fine (say why in the PR).
 *
 * Everything is read from the commit being checked (HEAD), never from the working copy: an
 * uncommitted fix can't hide a committed mismatch, and an untracked run record can't satisfy a
 * citation. The one working-copy read is the `--body` file. Read-only: runs git (no shell) and
 * never writes, fetches or pushes.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { info, warn, error } from '@void.01/advanced-logger';
import { NavMap, NAV_MAP_DIR, NAV_MAP_INDEX } from './nav-map.cjs';

const REPO_ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// Per-environment keys are documented in every env/env.<name>.example (listed from HEAD below).
// secrets.env.example holds the shared secrets, settings.env the shared run knobs.
const ENV_EXAMPLE = /^env\/env\.[^/]+\.example$/;
const ENV_SHARED_EXAMPLES = ['env/secrets.env.example', 'env/settings.env'];
// Same list as BLOCKED_TEST_ENVS in scripts/env.cjs (not exported there).
const BLOCKED_TEST_ENVS = ['prod', 'production'];
// The paths that decide what a run tested; matches CODE_PATHS in scripts/run-recorder.mjs.
const CONFIG_PATHS = ['playwright.config.ts', 'global-setup.ts', 'package.json', 'package-lock.json'];
const CODE_PATHS = ['tests', 'pages', 'utils', 'fixtures', 'scripts', ...CONFIG_PATHS];
// Fixtures Playwright provides itself. A fixtures file may override one (pageFixtures' `page`).
const BUILTIN_FIXTURES = new Set(['page', 'context', 'browser', 'browserName', 'request', 'storageState', 'baseURL', 'contextOptions']);
const STAMP = /\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.\d{3}Z/g;
const isRunRecord = (f) => /^docs\/runs\/.+\.json$/.test(f);
// A ticket key in a spec name or test title. Jira style (ABC-123) unless QA_TICKET_PATTERN gives
// another regex source, e.g. QA_TICKET_PATTERN='#\d+' for GitHub issues.
const TICKET_SOURCE = process.env.QA_TICKET_PATTERN || '\\b[A-Z][A-Z0-9]+-\\d+\\b';
const ticketRe = (flags = '') => new RegExp(TICKET_SOURCE, flags);

// ---------- arguments ----------

const argv = process.argv.slice(2);
const argValue = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const BASE_REF = argValue('--base') ?? 'origin/main';
const BODY_FILE = argValue('--body');
const USE_GH = !argv.includes('--no-gh');

// ---------- git and files ----------

function git(args, { allowFail = false } = {}) {
  const r = spawnSync('git', args, { cwd: REPO_ROOT, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (r.status !== 0) {
    if (allowFail) return null;
    throw new Error(`git ${args.join(' ')} failed: ${(r.stderr || '').trim()}`);
  }
  return r.stdout;
}
const lines = (s) => (s ?? '').split('\n').map((l) => l.trim()).filter(Boolean);
const readAt = (ref, rel) => git(['show', `${ref}:${rel}`], { allowFail: true });

/** Every path in the commit being checked, with its blob. Existence and listings come from here. */
const headBlob = new Map(
  git(['ls-tree', '-r', '-z', 'HEAD']).split('\0').filter(Boolean).map((l) => {
    const tab = l.indexOf('\t');
    return [l.slice(tab + 1), l.slice(0, tab).split(' ')[2]];
  }),
);
const headFiles = new Set(headBlob.keys());
const listHead = (prefix) => [...headFiles].filter((f) => f.startsWith(prefix)).sort();

const blobCache = new Map();
/** Loads many HEAD blobs in one git call (one `git show` per file is slow on Windows). */
function preloadBlobs(paths) {
  if (!paths.length) return;
  const r = spawnSync('git', ['cat-file', '--batch'], {
    cwd: REPO_ROOT,
    input: paths.map((p) => `HEAD:${p}\n`).join(''),
    maxBuffer: 256 * 1024 * 1024,
  });
  if (r.status !== 0) return;
  const out = r.stdout;
  let pos = 0;
  for (const p of paths) {
    const nl = out.indexOf(10, pos);
    if (nl < 0) break;
    const header = out.toString('utf8', pos, nl);
    pos = nl + 1;
    if (header.endsWith(' missing')) continue;
    const size = Number(header.split(' ')[2]);
    blobCache.set(p, out.toString('utf8', pos, pos + size));
    pos += size + 1; // the LF git prints after each object
  }
}
/** A file's contents at HEAD, or null if the commit doesn't have it. */
function readHead(rel) {
  if (!headFiles.has(rel)) return null;
  if (!blobCache.has(rel)) blobCache.set(rel, readAt('HEAD', rel));
  return blobCache.get(rel);
}

/** The nav map (index and every sub-map) as committed at HEAD. */
function navMapAtHead() {
  return new NavMap(new Map([...headFiles].filter(NavMap.isNavMapPath).map((p) => [p, readHead(p) ?? ''])));
}

/** Lines added on the branch, by file: { 'tests/x.spec.ts': ['line', ...] }. */
function addedLines(base, pathspecs) {
  const out = {};
  let file = null;
  for (const l of (git(['diff', '-U0', '--no-color', base, 'HEAD', '--', ...pathspecs]) ?? '').split('\n')) {
    if (l.startsWith('+++ ')) file = l.startsWith('+++ b/') ? l.slice(6) : null;
    else if (file && l.startsWith('+') && !l.startsWith('+++')) (out[file] ??= []).push(l.slice(1));
  }
  return out;
}

// ---------- findings ----------

const findings = [];
const fail = (check, msg) => findings.push({ level: 'error', check, msg });
const note = (check, msg) => findings.push({ level: 'warn', check, msg });

// ---------- setup ----------

const mergeBase = (git(['merge-base', BASE_REF, 'HEAD'], { allowFail: true }) ?? '').trim();
if (!mergeBase) {
  error.validation(`[check] no merge base with ${BASE_REF}. Fetch it first (git fetch origin), or pass --base <ref>.`);
  process.exit(2);
}
// --no-renames: a renamed run record is a deleted path (still cited?) plus an added one (cited?).
const changed = lines(git(['diff', '--name-only', '--no-renames', mergeBase, 'HEAD']));
const addedFiles = lines(git(['diff', '--name-only', '--no-renames', '--diff-filter=A', mergeBase, 'HEAD']));
const deletedFiles = lines(git(['diff', '--name-only', '--no-renames', '--diff-filter=D', mergeBase, 'HEAD']));
const uncommittedCode = lines(git(['status', '--porcelain', '--', ...CODE_PATHS]));
const addedRecords = addedFiles.filter(isRunRecord);
preloadBlobs([
  ...listHead('tests/'), ...listHead('pages/'), ...listHead('utils/'), ...listHead('fixtures/'),
  ...listHead('env/'), ...listHead('docs/coverage/'), ...[...headFiles].filter(NavMap.isNavMapPath), ...addedRecords,
].filter((f) => headFiles.has(f)));

let prBody = null;
let prBodySource = 'none';
if (BODY_FILE) {
  prBody = fs.readFileSync(path.resolve(BODY_FILE), 'utf8');
  prBodySource = `--body ${path.basename(BODY_FILE)}`;
} else if (USE_GH) {
  const r = spawnSync('gh', ['pr', 'view', '--json', 'body', '-q', '.body'], { cwd: REPO_ROOT, encoding: 'utf8' });
  if (r.status === 0) {
    prBody = r.stdout;
    prBodySource = 'the open PR';
  }
}

// ---------- 1. env keys ----------

function envKeys(rel) {
  const text = readHead(rel) ?? '';
  // A commented-out key (`# QA_X=`) is documented too: some keys are optional.
  return new Set([...text.matchAll(/^#?\s*([A-Z][A-Z0-9_]+)=/gm)].map((m) => m[1]));
}
const ENV_EXAMPLES = listHead('env/').filter((f) => ENV_EXAMPLE.test(f));
{
  const check = 'env keys';
  const perEnv = ENV_EXAMPLES.map(envKeys);
  const shared = new Set(ENV_SHARED_EXAMPLES.flatMap((f) => [...envKeys(f)]));
  const added = addedLines(mergeBase, ['.']);
  const addedText = Object.values(added).flat().join('\n');
  const newOnBranch = (key) => new RegExp(`\\b${key}\\b`).test(addedText);

  // A key one example file documents and another doesn't: every environment needs a value.
  const allKeys = new Set(perEnv.flatMap((keys) => [...keys]));
  for (const key of allKeys) {
    if (shared.has(key)) continue;
    const have = ENV_EXAMPLES.filter((f, i) => perEnv[i].has(key));
    const missing = ENV_EXAMPLES.filter((f, i) => !perEnv[i].has(key));
    if (!missing.length) continue;
    (newOnBranch(key) ? fail : note)(check, `${key} is in ${have.join(', ')} but not ${missing.join(', ')}`);
  }
  // Keys code requires by name. A key in only the shared files is fine (same on every env).
  const required = new Set();
  for (const [file, ls] of Object.entries(added)) {
    if (!/\.(ts|mjs|cjs|js)$/.test(file)) continue;
    for (const l of ls) for (const m of l.matchAll(/requireEnv\(\s*['"`]([A-Z][A-Z0-9_]+)['"`]/g)) required.add(m[1]);
  }
  for (const key of required) {
    if (shared.has(key)) continue;
    const absent = ENV_EXAMPLES.filter((f, i) => !perEnv[i].has(key));
    if (!ENV_EXAMPLES.length) fail(check, `requireEnv('${key}') is new on this branch and there is no env/env.<name>.example to document it in`);
    else if (absent.length) fail(check, `requireEnv('${key}') is new on this branch but missing from ${absent.join(' and ')}`);
  }
}

// ---------- 2. run records: cited and committed ----------

const records = addedRecords
  .map((file) => {
    try {
      return { file, stamp: path.basename(file, '.json'), ...JSON.parse(readHead(file) ?? 'null') };
    } catch {
      fail('run records', `${file} is not valid JSON`);
      return null;
    }
  })
  .filter((r) => r && r.timestamp)
  .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
{
  const check = 'run records';
  const coverageText = listHead('docs/coverage/').filter((f) => f.endsWith('.json')).map((f) => readHead(f)).join('\n');
  const citingText = [navMapAtHead().text, coverageText, prBody ?? ''].join('\n');

  for (const r of records) {
    if (citingText.includes(r.stamp)) continue;
    if (prBody === null) note(check, `${r.file} isn't cited in the nav map or a coverage record; no PR body to check (pass --body <file>)`);
    else fail(check, `${r.file} is committed but not cited in the nav map, a coverage record or the PR description (${prBodySource}); drop it if it's superseded`);
  }
  // Cited on this branch (or in the PR body) but not in the commit.
  const citedNow = new Set([
    ...Object.values(addedLines(mergeBase, [NAV_MAP_INDEX, NAV_MAP_DIR, 'docs/coverage'])).flat().join('\n').matchAll(STAMP),
    ...(prBody ?? '').matchAll(STAMP),
  ].map((m) => m[0]));
  for (const stamp of citedNow) {
    if (!headFiles.has(`docs/runs/${stamp}.json`)) {
      fail(check, `docs/runs/${stamp}.json is cited but not committed on this branch`);
    }
  }
  // Deleted on this branch while a citation that was already there still points at it.
  const stillCited = new Set([...citingText.matchAll(STAMP)].map((m) => m[0]));
  for (const file of deletedFiles.filter(isRunRecord)) {
    const stamp = path.basename(file, '.json');
    if (stillCited.has(stamp)) fail(check, `${file} was deleted on this branch but the nav map, a coverage record or the PR description still cites it`);
  }
  for (const r of records) {
    if (BLOCKED_TEST_ENVS.includes(r.testEnv)) fail(check, `${r.file} ran against ${r.testEnv}: production runs are blocked and must not be committed`);
  }
}

// ---------- 3. does the newest run cover the pushed code? ----------

const importCache = new Map();
/** A file's relative imports: [{ file, names }], `names` being the local names it binds them to. */
function importsOf(rel) {
  if (importCache.has(rel)) return importCache.get(rel);
  const text = readHead(rel) ?? '';
  const out = [];
  // `import type` (and `export type ... from`) is erased at compile time, so it isn't an edge.
  const re = /(?:import\s+(type\s+)?(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*|import\s*\(\s*|require\(\s*|export\s+(type\s+)?(?:\*|\{[^}]*\})\s*from\s*)['"](\.[^'"]+)['"]/g;
  for (const m of text.matchAll(re)) {
    if (m[1] || m[4]) continue;
    const braced = (m[3] ?? '').split(',').map((n) => n.trim()).filter(Boolean);
    // `import { type A, type B } from` is type-only too.
    if (!m[2] && braced.length && braced.every((n) => n.startsWith('type '))) continue;
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(rel), m[5]));
    const file = [base, `${base}.ts`, `${base}.mjs`, `${base}.cjs`, `${base}.js`, `${base}/index.ts`].find((c) => headFiles.has(c));
    if (!file) continue;
    // `import { X as Y }` binds Y: that's the name the file constructs and the fixtures name.
    const names = [m[2], ...braced.filter((n) => !n.startsWith('type ')).map((n) => n.split(/\s+as\s+/).pop())].filter(Boolean);
    out.push({ file, names });
  }
  importCache.set(rel, out);
  return out;
}

const accessorCache = new Map();
/** For a fixtures file: class name -> the names a spec reaches it by (fixture or getter names). */
function accessorsOf(fixtureFile) {
  if (accessorCache.has(fixtureFile)) return accessorCache.get(fixtureFile);
  const text = readHead(fixtureFile) ?? '';
  const map = new Map();
  for (const m of text.matchAll(/new\s+([A-Z]\w*)\s*\(/g)) {
    const before = text.slice(Math.max(0, m.index - 400), m.index);
    // `adminHomePage: async ({ page }, use) => use(new AdminHomePage(page))` (a fixture) or
    // `this.get('manageUsersPage', (p) => new ManageUsersPage(p))` (a lazy page-object registry).
    const keys = [...before.matchAll(/\b([a-z][A-Za-z0-9]*)(?:\s*:\s*async\b|'\s*,\s*\()/g)];
    if (keys.length) (map.get(m[1]) ?? map.set(m[1], new Set()).get(m[1])).add(keys.at(-1)[1]);
  }
  accessorCache.set(fixtureFile, map);
  return map;
}

const fixtureDefCache = new Map();
/**
 * The fixtures a file defines with `test.extend({ ... })`: name -> { deps, auto, klass, text }.
 * `deps` are the fixtures its setup destructures, `auto` whether Playwright runs it for every
 * test, `klass` the class its type declares (`ordersPage: OrdersPage;`), `text` the definition
 * itself, which names every page object the setup builds.
 */
function fixturesOf(fixtureFile) {
  if (fixtureDefCache.has(fixtureFile)) return fixtureDefCache.get(fixtureFile);
  const text = readHead(fixtureFile) ?? '';
  const defs = new Map();
  const start = text.search(/\.extend\b[^(]*\(\s*\{/);
  if (start >= 0) {
    const body = text.slice(start);
    // Definitions sit at one indentation inside extend({ ... }); the first one sets it, so a
    // nested `key: async ({ ... })` deeper inside a setup body isn't taken for a fixture.
    const indent = body.match(/^([ \t]*)\w+\s*:\s*(?:\[\s*)?(?:async\s*)?\(\s*\{[^}]*\}/m)?.[1] ?? '  ';
    const heads = [...body.matchAll(new RegExp(`^${indent}(\\w+)\\s*:\\s*(?:\\[\\s*)?(?:async\\s*)?\\(\\s*\\{([^}]*)\\}`, 'gm'))];
    heads.forEach((m, i) => {
      const segment = body.slice(m.index, heads[i + 1]?.index ?? body.length);
      const deps = new Set(m[2].split(',').map((d) => d.trim().split(/[\s:=]/)[0]).filter(Boolean));
      const klass = text.match(new RegExp(`^\\s*${m[1]}\\s*:\\s*([A-Z]\\w*)\\s*;`, 'm'))?.[1];
      defs.set(m[1], { deps, auto: /\{\s*auto:\s*true/.test(segment), klass, text: segment });
    });
  }
  fixtureDefCache.set(fixtureFile, defs);
  return defs;
}

const identifiers = (text) => new Set([...text.matchAll(/\b[A-Za-z_]\w*\b/g)].map((m) => m[0]));
// Block comments and whole-line `//` comments go: a fixture named in a doc comment isn't used.
// A trailing `// ...` after code is left alone, since `//` also appears inside URL strings.
const withoutComments = (text) => text.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^[ \t]*\/\/.*$/gm, '');

/**
 * The repo files a spec depends on: its imports, followed transitively. Fixture files (which
 * import every page object to wire them up) are followed only into the page objects the spec's
 * tests actually run: the fixtures the spec names, every `auto` fixture, and what those depend
 * on, transitively (ordersPage's setup may run settingsPage, which runs adminHomePage).
 * Otherwise every spec would "use" every page.
 */
const closureCache = new Map();
function importClosure(entry) {
  if (closureCache.has(entry)) return closureCache.get(entry);
  const seen = new Set();
  const fixtureEdges = []; // { fixture, file, names }
  const visit = (rel) => {
    const stack = [rel];
    while (stack.length) {
      const cur = stack.pop();
      if (seen.has(cur)) continue;
      seen.add(cur);
      const isFixture = cur.startsWith('fixtures/') && cur !== entry;
      for (const imp of importsOf(cur)) {
        if (isFixture && imp.file.startsWith('pages/')) fixtureEdges.push({ fixture: cur, ...imp });
        else stack.push(imp.file);
      }
    }
  };
  visit(entry);
  // Add page objects reached through fixtures when the tests run them, until nothing new.
  for (let added = true; added; ) {
    added = false;
    // The spec, its test-side helpers and the utils it calls name fixtures (a flow helper under
    // utils/ reaches `pages.checkoutPage` on the spec's behalf). Page objects don't:
    // they import what they use, which is already followed.
    const used = identifiers([...seen].filter((f) => /^(tests|utils)\//.test(f)).map((f) => withoutComments(readHead(f) ?? '')).join('\n'));
    const defs = new Map();
    for (const f of seen) {
      if (!f.startsWith('fixtures/')) continue;
      for (const [name, def] of fixturesOf(f)) {
        const prev = defs.get(name);
        defs.set(name, prev ? { ...def, deps: new Set([...prev.deps, ...def.deps]), auto: prev.auto || def.auto, text: `${prev.text}\n${def.text}` } : def);
      }
    }
    // An override of a Playwright built-in (`page`) runs for every test, but what it adds is
    // gated on the non-built-in fixtures it asks for (`page` logs in as another user only under
    // `loginAs`), so it counts when the spec names those. Anything else counts when named.
    // The gate applies wherever the override is reached: every page fixture depends on `page`,
    // which must not drag the loginAs-only work into every spec.
    const builtinRuns = (name) => {
      const def = defs.get(name);
      return !def || [...def.deps].filter((d) => !BUILTIN_FIXTURES.has(d)).every((w) => used.has(w));
    };
    const queue = [];
    for (const [name, def] of defs) {
      if (def.auto || (BUILTIN_FIXTURES.has(name) ? builtinRuns(name) : used.has(name))) queue.push(name);
    }
    const selected = new Set();
    while (queue.length) {
      const name = queue.pop();
      if (selected.has(name)) continue;
      selected.add(name);
      for (const d of defs.get(name)?.deps ?? []) {
        if (!BUILTIN_FIXTURES.has(d) || builtinRuns(d)) queue.push(d);
      }
    }
    const words = new Set(used);
    for (const name of selected) {
      const def = defs.get(name);
      if (!def) continue;
      if (def.klass) words.add(def.klass);
      for (const w of identifiers(def.text)) words.add(w);
    }
    for (const edge of fixtureEdges) {
      if (seen.has(edge.file)) continue;
      const accessors = accessorsOf(edge.fixture);
      const reach = edge.names.flatMap((n) => [n, ...(accessors.get(n) ?? [])]);
      if (reach.some((w) => words.has(w))) {
        visit(edge.file);
        added = true;
      }
    }
  }
  closureCache.set(entry, seen);
  return seen;
}
// `--uses <spec>`: print what the checker thinks a spec depends on, and stop. For when a warning
// names a spec you don't think uses the changed file.
if (argValue('--uses')) {
  const spec = path.posix.normalize(argValue('--uses').replace(/\\/g, '/')).replace(/^(\.\/)+/, '');
  if (!headFiles.has(spec)) {
    error.validation(`[check] ${spec} isn't in HEAD (give the committed path from the repo root)`);
    process.exit(2);
  }
  const deps = [...importClosure(spec)].filter((f) => f !== spec).sort();
  info.log(`[check] ${spec} depends on ${deps.length} file(s):`);
  for (const f of deps) info.log(`  ${f}`);
  process.exit(0);
}

/** The spec file a record's test name points at, as recorded (relative to its project's testDir). */
const recordSpec = (name) => name.split(' > ')[0].replace(/\\/g, '/');
const runsSpec = (spec, recorded) => spec === recorded || spec.endsWith(`/${recorded}`);
// A skipped test is listed in the record but didn't execute: it's no evidence the spec ran, and
// it must not replace an earlier run that did. (An expected failure is recorded as `passed`;
// the record can't tell them apart, so that stays a judgement item.)
const executed = (t) => t.status !== 'skipped';
const testsRun = (record, spec) => (record.tests ?? []).filter((t) => executed(t) && runsSpec(spec, recordSpec(t.name)));
{
  const check = 'run covers code';
  const changedSpecs = changed.filter((f) => /^tests\/.+\.spec\.ts$/.test(f) && headFiles.has(f));
  for (const spec of changedSpecs) {
    const newest = [...records].reverse().find((r) => testsRun(r, spec).length > 0);
    if (!newest) {
      note(check, `${spec} changed, and no run record on this branch ran it (skipped doesn't count)`);
      continue;
    }
    const mine = testsRun(newest, spec);
    const failed = mine.filter((t) => t.status === 'failed');
    if (failed.length) fail(check, `${spec}: its newest run (${newest.stamp}) has ${failed.length} failed: ${failed.map((t) => t.name.split(' > ').pop()).join('; ')}`);

    if (!newest.commit) {
      note(check, `${spec}: ${newest.stamp} predates the record's commit field; check by hand that nothing it runs changed after it`);
      continue;
    }
    if (git(['merge-base', '--is-ancestor', newest.commit, 'HEAD'], { allowFail: true }) === null) {
      note(check, `${spec}: ${newest.stamp} ran ${newest.commit.slice(0, 7)}, which isn't in this branch's history (rebased?); re-run it`);
      continue;
    }
    const since = new Set(lines(git(['diff', '--name-only', '--no-renames', newest.commit, 'HEAD', '--', ...CODE_PATHS])));
    // Paths the run had as local edits ran in their edited form. The record stores each one's
    // blob (git hash-object as run), so the commit covers it only if HEAD holds that same
    // content: a path edited again after the run, or reverted, is stale. A record from before
    // the blob was stored (a bare path) can only be taken on trust, and gets a WARN.
    const ranLocal = new Map((newest.uncommitted ?? []).map((u) => (typeof u === 'string' ? [u, undefined] : [u.path, u.blob ?? null])));
    // 'stale': HEAD doesn't hold what ran. 'unproven': ran with a local edit whose content the
    // record didn't store. 'fresh': otherwise.
    const freshness = (f) => {
      if (!ranLocal.has(f)) return since.has(f) ? 'stale' : 'fresh';
      const blob = ranLocal.get(f);
      if (blob === undefined) return 'unproven';
      return blob === (headBlob.get(f) ?? null) ? 'fresh' : 'stale';
    };
    const closure = [...importClosure(spec)];
    const stale = closure.filter((f) => freshness(f) === 'stale');
    if (stale.length) fail(check, `${spec}: changed after its newest run (${newest.stamp}): ${stale.join(', ')}. Re-run it and cite the new record.`);
    const unproven = [...closure, ...CONFIG_PATHS].filter((f) => freshness(f) === 'unproven');
    if (unproven.length) note(check, `${spec}: ${newest.stamp} ran with uncommitted edits to ${unproven.join(', ')} and didn't record their content; make sure they were committed as run`);
    // Config is in no import closure, but it decides what ran: the same test, as a WARN.
    for (const cfg of CONFIG_PATHS.filter((f) => freshness(f) === 'stale')) {
      note(check, `${spec}: ${cfg} changed after its newest run (${newest.stamp})`);
    }
  }

  // Shared code changed with no spec changed: a page object or helper used by specs nobody ran.
  const sharedChanged = changed.filter((f) => /^(pages|utils|fixtures)\/.+\.(ts|mjs|cjs)$/.test(f) && headFiles.has(f));
  if (sharedChanged.length) {
    const allSpecs = listHead('tests/').filter((f) => f.endsWith('.spec.ts'));
    const users = new Map(sharedChanged.map((f) => [f, []]));
    for (const spec of allSpecs) {
      const closure = importClosure(spec);
      for (const f of sharedChanged) if (closure.has(f)) users.get(f).push(spec);
    }
    const ranOnBranch = (spec) => records.some((r) => testsRun(r, spec).length > 0);
    for (const [f, specs] of users) {
      if (specs.length === 0) continue;
      const notRun = specs.filter((s) => !ranOnBranch(s));
      if (notRun.length === specs.length) {
        note(check, `${f} changed and is used by ${specs.length} spec(s), none run on this branch: ${notRun.slice(0, 5).join(', ')}${notRun.length > 5 ? ', …' : ''}. Run them, or move the change to its own PR.`);
      } else if (notRun.length) {
        note(check, `${f} changed; ${notRun.length} of the ${specs.length} specs using it weren't run on this branch: ${notRun.slice(0, 5).join(', ')}${notRun.length > 5 ? ', …' : ''}`);
      }
    }
  }
}

// ---------- 4. nav map lost nothing, and stays navigable ----------
// The map is an index plus one file per area (scripts/nav-map.cjs). A flow may move between
// files; it must not disappear, be defined twice, or sit in a sub-map grown too long to open.
{
  const check = 'nav map';
  const head = navMapAtHead();
  const before = NavMap.atRef((args) => git(args, { allowFail: true }), mergeBase).flowNames();
  const after = head.flowNames();
  for (const flow of before) {
    if (!after.has(flow)) fail(check, `flow "${flow}" was in the nav map on main and is gone (a merge that took one side?). If you renamed it, say so in the PR.`);
  }
  for (const { name, files } of head.duplicateFlows()) {
    fail(check, `flow "${name}" is defined in more than one place (${files.join(', ')}); keep one entry and extend it`);
  }
  for (const { file, lines: count } of head.oversized()) {
    note(check, `${file} has ${count} lines; split it into narrower areas and list each in ${NAV_MAP_INDEX}`);
  }
}

// ---------- 5. spec file names ----------
// A name that starts with a ticket key as written (ABC-123-login.spec.ts), or lowercased
// (abc-123-login.spec.ts) when ABC is a project some coverage record already names. The second
// rule keeps a feature name like step-2.spec.ts from reading as a ticket.
{
  const leading = new RegExp(`^(?:${TICKET_SOURCE})`);
  const knownPrefixes = new Set(listHead('docs/coverage/')
    .filter((p) => p.endsWith('.json'))
    .map((p) => path.basename(p, '.json').match(/^([A-Za-z][A-Za-z0-9]*)-\d+$/)?.[1]?.toUpperCase())
    .filter(Boolean));
  for (const f of addedFiles) {
    if (!/^tests\/.*\.spec\.ts$/.test(f)) continue;
    const base = path.basename(f);
    const lowered = base.toUpperCase().match(leading)?.[0];
    if (leading.test(base) || (lowered && knownPrefixes.has(lowered.split('-')[0]))) {
      fail('spec names', `${f} is named after a ticket; put the tests in the feature-area spec and the key in the test title`);
    }
  }
}

// ---------- 6. coverage records ----------
{
  const check = 'coverage';
  const added = addedLines(mergeBase, ['tests']);
  const keys = new Set();
  for (const [file, ls] of Object.entries(added)) {
    if (!file.endsWith('.spec.ts')) continue;
    for (const l of ls) {
      // The title is the first string argument of test(...) or test.describe(...).
      for (const call of l.matchAll(/\b(?:test|describe)(?:\.\w+)*\(\s*(['"`])(.*?)\1/g)) {
        for (const m of call[2].matchAll(ticketRe('g'))) keys.add(m[0]);
      }
    }
  }
  for (const key of keys) {
    if (!headFiles.has(`docs/coverage/${key}.json`)) {
      note(check, `a test title names ${key}, and docs/coverage/${key}.json doesn't exist (fine if ${key} is only referenced, not tested here)`);
    }
  }
  for (const f of changed.filter((c) => /^docs\/coverage\/.+\.json$/.test(c))) {
    const text = readHead(f);
    if (!text) continue;
    let c;
    try {
      c = JSON.parse(text);
    } catch {
      fail(check, `${f} is not valid JSON`);
      continue;
    }
    if (c.ac_automated + c.ac_manual !== c.ac_total) fail(check, `${f}: ac_automated (${c.ac_automated}) + ac_manual (${c.ac_manual}) != ac_total (${c.ac_total})`);
    for (const t of c.tests ?? []) {
      if (!headFiles.has(t.file)) fail(check, `${f}: tests lists ${t.file}, which isn't in this commit`);
    }
    // The newest run on the branch that executed one of this record's specs, not the branch's
    // newest run overall: another ticket's run says nothing about this record's date.
    const ranHere = [...records].reverse().find((r) => (c.tests ?? []).some((t) => testsRun(r, t.file).length > 0));
    const newestRun = ranHere?.timestamp?.slice(0, 10);
    if (newestRun && c.date && c.date < newestRun) note(check, `${f}: date ${c.date} is older than the newest run of its tests on this branch (${newestRun})`);
  }
  // A spec deleted (or renamed) on this branch while an untouched coverage record still lists
  // it. Only paths this branch deleted: a record already broken on main isn't this PR's.
  const deleted = new Set(deletedFiles);
  const changedSet = new Set(changed);
  for (const f of listHead('docs/coverage/').filter((p) => p.endsWith('.json') && !changedSet.has(p))) {
    let c;
    try {
      c = JSON.parse(readHead(f) ?? 'null');
    } catch {
      continue;
    }
    const gone = (c?.tests ?? []).map((t) => t.file).filter((p) => deleted.has(p));
    if (gone.length) fail(check, `${f}: tests lists ${gone.join(', ')}, deleted on this branch; update the record or restore the spec`);
  }
}

// ---------- 7. addresses in code ----------
// Hosts and URLs differ per environment, so code reads them from env (BASE_URL, requireEnv) and
// navigates by relative path. Flags any http(s) URL literal, and any mention of a BASE_URL host
// from the env example files (an email address at that domain included), in added test code.
{
  const hosts = new Set();
  for (const f of ENV_EXAMPLES) {
    for (const m of (readHead(f) ?? '').matchAll(/^#?\s*BASE_URL\s*=\s*['"]?([^'"\s]+)/gm)) {
      let host;
      try {
        host = new URL(m[1]).hostname.toLowerCase();
      } catch {
        continue; // a placeholder that isn't a URL names no host to look for
      }
      if (!host || host === 'localhost' || /^\d+(\.\d+){3}$/.test(host)) continue;
      hosts.add(host);
      // The registrable part too (app.example.com -> example.com), so an address at the
      // company domain is caught, not just the app host itself.
      const parts = host.split('.');
      if (parts.length > 2) hosts.add(parts.slice(-2).join('.'));
    }
  }
  const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const hostRe = hosts.size ? new RegExp(`(?<![\\w-])(?:[\\w-]+\\.)*(?:${[...hosts].map(escapeRe).join('|')})(?![\\w-])`, 'gi') : null;
  const added = addedLines(mergeBase, ['tests', 'pages', 'utils', 'fixtures']);
  for (const [file, ls] of Object.entries(added)) {
    for (const l of ls) {
      const urlRe = /\bhttps?:\/\/[^\s'"`)]+/gi;
      const urls = [...l.matchAll(urlRe)].map((m) => m[0]);
      // Hosts outside the URLs already reported (an email address, a bare hostname).
      const bare = hostRe ? [...l.replace(urlRe, ' ').matchAll(hostRe)].map((m) => m[0]) : [];
      for (const hit of new Set([...urls, ...bare])) {
        note('addresses', `${file}: ${hit} in code; read hosts, URLs and accounts from env (they differ per env, and a person's address doesn't belong in the repo)`);
      }
    }
  }
}

// ---------- report ----------

const head = (git(['rev-parse', '--short', 'HEAD']) ?? '').trim();
info.log(`[check] ${head} against ${BASE_REF} (merge base ${mergeBase.slice(0, 7)}); ${changed.length} files changed; PR body: ${prBodySource}`);
if (uncommittedCode.length) warn.log(`[check] ${uncommittedCode.length} uncommitted change(s) under code paths are not checked; commit them first`);
const errors = findings.filter((f) => f.level === 'error');
const warnings = findings.filter((f) => f.level === 'warn');
for (const f of errors) error.validation(`[${f.check}] ${f.msg}`);
for (const f of warnings) warn.log(`[${f.check}] ${f.msg}`);
if (findings.length === 0) info.success('[check] nothing found');
else info.log(`[check] ${errors.length} error(s), ${warnings.length} warning(s)`);
process.exit(errors.length ? 1 : 0);
