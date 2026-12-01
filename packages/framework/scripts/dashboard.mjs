/**
 * Generates one app's docs/dashboard/index.html from git history, the app's nav map (index and
 * sub-maps), its tests/, and its two committed record types (docs/coverage/*.json,
 * docs/runs/*.json), then opens it. Paths here are relative to the app folder (apps/<app>/); the
 * app is the one `void dashboard` runs in (or VOID_APP_ROOT names), see core/app/AppContext.cjs.
 *
 * Numbers are grouped by calendar month: the last QA_DASHBOARD_MONTHS months (default 6),
 * the current one included. Card headlines read the last completed month, since a month in
 * progress reads near zero for its first days and makes a healthy trend look stalled.
 *
 * No CDN, no build step, no dependency beyond Node itself: charts are hand-rolled inline
 * SVG so the page is fully self-contained and works offline. Run with `npm run dashboard` from the
 * app folder (or `npm run dashboard -w apps/<app>`).
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { info } from '@void.01/advanced-logger';
import { NavMap, NAV_MAP_DIR, NAV_MAP_INDEX } from './nav-map.cjs';
import appContextModule from '../core/app/AppContext.cjs';

const { AppContext } = appContextModule;
// Where the page is written, inside the app folder.
const OUTPUT_SEGMENTS = ['docs', 'dashboard', 'index.html'];

/**
 * What the dashboard reads and writes, for the current app. Git runs at the repository root (the
 * history is the repository's), so every path handed to git is repo-relative (apps/<app>/tests),
 * while records and the output are read and written on disk inside the app. Resolved on first
 * use rather than at import, so a sibling page that imports only the shared look exported below
 * doesn't need an app.
 */
class DashboardSource {
  constructor(app) {
    this.app = app;
    this.repoRoot = AppContext.repoRoot(app.root);
  }

  static current() {
    DashboardSource.cache ??= new DashboardSource(AppContext.current());
    return DashboardSource.cache;
  }

  get name() {
    return this.app.name;
  }
  /** The app folder, repo-relative ('' when the app is the repository root). */
  get appDir() {
    return this.app.display(this.app.root);
  }
  /** The app's tests folder, repo-relative: a git pathspec. */
  get testsPath() {
    return this.app.display(this.app.testsDir);
  }
  get coverageDir() {
    return this.app.coverageDir;
  }
  get runsDir() {
    return this.app.runsDir;
  }
  get outputPath() {
    return this.app.resolve(...OUTPUT_SEGMENTS);
  }

  navMapAt(sha) {
    return NavMap.atRef(git, sha, this.appDir);
  }
}
const source = () => DashboardSource.current();
const MONTHS = Math.max(1, Number.parseInt(process.env.QA_DASHBOARD_MONTHS || '6', 10) || 6);
// How many of the newest run records the run-history table lists.
const RECENT_RUNS = 20;

// ---------------------------------------------------------------------------
// git helpers: every spawnSync uses shell: win32 only, matching scripts/codegen.mjs
// ---------------------------------------------------------------------------

function git(args) {
  const result = spawnSync('git', args, {
    cwd: source().repoRoot,
    encoding: 'utf8',
    maxBuffer: 1024 * 1024 * 64,
    shell: process.platform === 'win32',
  });
  if (result.status !== 0) return '';
  return result.stdout ?? '';
}

const US = '\x1f'; // unit separator, safe inside commit subjects
// Which ref every history query walks. Defaults to HEAD (whatever branch you're on, the
// normal case). Override for a one-off run against a ref you haven't checked out locally,
// e.g. `QA_DASHBOARD_REF=origin/main npm run dashboard`, without switching branches.
const REF = process.env.QA_DASHBOARD_REF || 'HEAD';

function getAllCommitsDesc() {
  const out = git(['log', REF, '--date=iso-strict', `--pretty=format:%H${US}%ad${US}%an${US}%s`]);
  if (!out.trim()) return [];
  return out.split('\n').filter(Boolean).map((line) => {
    const [sha, date, author, subject] = line.split(US);
    return { sha, date: new Date(date), author, subject };
  });
}

function commitShaAsOf(commitsAsc, cutoff) {
  let result = null;
  for (const c of commitsAsc) {
    if (c.date.getTime() <= cutoff.getTime()) result = c.sha;
    else break;
  }
  return result;
}

// ---------------------------------------------------------------------------
// periods: calendar months in UTC, oldest first
// ---------------------------------------------------------------------------

function formatDay(date) {
  return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function buildMonths(now, count) {
  const out = [];
  for (let back = count - 1; back >= 0; back--) {
    const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - back, 1));
    const next = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    const end = new Date(next.getTime() - 1);
    const label = start.toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
    const status = end < now ? 'done' : 'live';
    out.push({
      key: start.toISOString().slice(0, 7), name: label, label, group: label,
      start, end, dates: `${formatDay(start)} to ${formatDay(end)}`, status, isCurrent: status === 'live',
    });
  }
  return out;
}

const inPeriod = (date, p) => date >= p.start && date <= p.end;

// ---------------------------------------------------------------------------
// rate/metric helper: "no data yet" and "a real zero" are different answers, and the
// charts draw them differently, so a metric with nothing to divide by says so.
// ---------------------------------------------------------------------------

function rate(numerator, denominator) {
  if (!denominator) return { hasData: false, value: null };
  return { hasData: true, value: numerator / denominator };
}

// ---------------------------------------------------------------------------
// nav map parsing
// ---------------------------------------------------------------------------

function parseNavMap(content) {
  const flowRe = /^#{3,4} flow: (.+)$/gm;
  const matches = [...content.matchAll(flowRe)];
  return matches.map((m, i) => {
    const start = m.index;
    const end = i + 1 < matches.length ? matches[i + 1].index : content.length;
    const block = content.slice(start, end);
    const name = m[1].trim();
    const statusMatch = block.match(/\*\*Status:\*\*\s*(verified|unverified)/i);
    return {
      name,
      status: statusMatch ? statusMatch[1].toLowerCase() : 'unknown',
      isPlaceholder: /^TODO\b/i.test(name),
    };
  });
}

function navMapSummary(flows) {
  const real = flows.filter((f) => !f.isPlaceholder);
  return {
    total: real.length,
    verified: real.filter((f) => f.status === 'verified').length,
    placeholders: flows.length - real.length,
  };
}

// ---------------------------------------------------------------------------
// per-commit snapshot (nav map state, test layer split), cached by sha since several
// months in a quiet period resolve to the same commit.
// ---------------------------------------------------------------------------

const snapshotCache = new Map();

function listSpecFilesAt(sha) {
  const out = git(['ls-tree', '-r', '--name-only', sha, '--', source().testsPath]);
  if (!out.trim()) return [];
  return out.split('\n').filter((p) => p.endsWith('.spec.ts'));
}

function layerSplitAt(sha, files) {
  let api = 0;
  let ui = 0;
  for (const file of files) {
    const content = git(['show', `${sha}:${file}`]) || '';
    api += (content.match(/async\s*\(\s*\{[^}]*\brequest\b[^}]*\}/g) || []).length;
    ui += (content.match(/async\s*\(\s*\{[^}]*\bpage\b[^}]*\}/g) || []).length;
  }
  return { api, ui, total: api + ui };
}

function getSnapshotAt(sha) {
  if (snapshotCache.has(sha)) return snapshotCache.get(sha);
  const navMap = navMapSummary(parseNavMap(source().navMapAt(sha).text));
  const layer = layerSplitAt(sha, listSpecFilesAt(sha));
  const snap = { navMap, layer };
  snapshotCache.set(sha, snap);
  return snap;
}

// ---------------------------------------------------------------------------
// assertion-weakening signal: computed over the non-merge commits touching tests/ inside
// the window, then bucketed into months.
// ---------------------------------------------------------------------------

function getTestTouchingCommits(since) {
  const out = git(['log', REF, '--no-merges', `--since=${since.toISOString()}`, '--date=iso-strict',
    `--pretty=format:%H${US}%ad${US}%s`, '--', `${source().testsPath}/`]);
  if (!out.trim()) return [];
  return out.split('\n').filter(Boolean).map((line) => {
    const [sha, date, subject] = line.split(US);
    return { sha, date: new Date(date), subject };
  });
}

function isCommitFlagged(sha) {
  const diff = git(['show', sha, '--unified=0', '--', `${source().testsPath}/`]);
  const lines = diff.split('\n');
  const added = lines.filter((l) => l.startsWith('+') && !l.startsWith('+++'));
  const removed = lines.filter((l) => l.startsWith('-') && !l.startsWith('---'));
  const expectAdded = added.filter((l) => /\bexpect(\.soft)?\(/.test(l)).length;
  const expectRemoved = removed.filter((l) => /\bexpect(\.soft)?\(/.test(l)).length;
  // A conditional runtime skip, e.g. test.skip(testInfo.project.name !== 'admin', reason), is
  // the legitimate way to scope a test to the right persona. Only flag an unconditional skip:
  // a bare modifier, a test.skip('title', fn) that defines a permanently-skipped test, or
  // describe.skip(...).
  const skipAdded = added.some((l) => {
    if (/describe\.skip\(/.test(l)) return true;
    if (/\.(skip|fixme)\(\s*\)/.test(l)) return true;
    if (/test\.(skip|fixme)\(\s*['"`]/.test(l)) return true;
    return false;
  });

  const nameStatus = git(['show', sha, '--name-status', '--diff-filter=D', '--', `${source().testsPath}/`]);
  let deletedWithExpects = false;
  for (const line of nameStatus.split('\n')) {
    const m = line.match(/^D\s+(.+\.spec\.ts)$/);
    if (!m) continue;
    const parentContent = git(['show', `${sha}^:${m[1]}`]) || '';
    if (/\bexpect\(/.test(parentContent)) deletedWithExpects = true;
  }

  return { flagged: expectRemoved > expectAdded || skipAdded || deletedWithExpects };
}

// ---------------------------------------------------------------------------
// disk-based record readers: docs/coverage/*.json and docs/runs/*.json are read from the
// working tree as it is right now, not from a historical git state.
// ---------------------------------------------------------------------------

function readJsonFilesInDir(dir) {
  if (!fs.existsSync(dir)) return [];
  const out = [];
  for (const name of fs.readdirSync(dir)) {
    if (!name.endsWith('.json')) continue;
    try {
      out.push({ file: name, ...JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8')) });
    } catch {
      // skip a malformed record rather than crash the whole dashboard
    }
  }
  return out;
}

const testedCount = (r) => (r.passed || 0) + (r.failed || 0) + (r.flaky || 0) + (r.skipped || 0);
const isUnbacked = (r) => (Array.isArray(r.tests) ? r.tests.length : 0) < (Number(r.ac_automated) || 0);

// ---------------------------------------------------------------------------
// build every metric series
// ---------------------------------------------------------------------------

function buildDashboardData() {
  const commitsDesc = getAllCommitsDesc();
  if (commitsDesc.length === 0) {
    throw new Error('No git history found. Is this repo cloned with its history intact?');
  }
  const commitsAsc = commitsDesc.slice().reverse();
  const now = new Date();
  const months = buildMonths(now, MONTHS);
  const windowStart = months[0].start;
  const headlineMonth = months.filter((p) => p.status === 'done').pop() || months[0];
  const liveMonth = months.find((p) => p.status === 'live') || null;

  const coverageRecords = readJsonFilesInDir(source().coverageDir);
  const runRecords = readJsonFilesInDir(source().runsDir)
    .filter((r) => r.timestamp && !Number.isNaN(new Date(r.timestamp).getTime()))
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
  const testCommits = getTestTouchingCommits(windowStart).map((c) => ({ ...c, flagged: isCommitFlagged(c.sha).flagged }));

  // One bar per month; the headline is the last completed month, "so far" the current one.
  const byMonth = (fn) => {
    const series = months.map((p) => ({ ...p, ...fn(p, p.end < now ? p.end : now) }));
    return {
      series,
      headline: series[months.indexOf(headlineMonth)],
      live: liveMonth ? series[months.indexOf(liveMonth)] : null,
    };
  };
  const snapAt = (at) => {
    const sha = commitShaAsOf(commitsAsc, at);
    return sha ? getSnapshotAt(sha) : null;
  };
  // A coverage record belongs to the month of its `date`: the newest run its counts rest on.
  const recordsIn = (p) => coverageRecords.filter((r) => r.date && inPeriod(new Date(`${r.date}T00:00:00Z`), p));
  const runsIn = (p, at) => runRecords.filter((r) => new Date(r.timestamp) >= p.start && new Date(r.timestamp) <= at);

  const metrics = {
    navVerified: byMonth((p, at) => {
      const s = snapAt(at);
      return s ? rate(s.navMap.verified, s.navMap.total) : rate(0, 0);
    }),
    acAutomationRate: byMonth((p) => {
      const recs = recordsIn(p);
      return rate(recs.reduce((a, r) => a + (Number(r.ac_automated) || 0), 0), recs.reduce((a, r) => a + (Number(r.ac_total) || 0), 0));
    }),
    credibilityFlagRate: byMonth((p) => {
      const recs = recordsIn(p);
      return rate(recs.filter(isUnbacked).length, recs.length);
    }),
    apiUiSplit: byMonth((p, at) => {
      const s = snapAt(at);
      return s ? rate(s.layer.api, s.layer.total) : rate(0, 0);
    }),
    flakyRate: byMonth((p, at) => {
      const recs = runsIn(p, at);
      return rate(recs.reduce((a, r) => a + (r.flaky || 0), 0), recs.reduce((a, r) => a + testedCount(r), 0));
    }),
    failureRate: byMonth((p, at) => {
      const recs = runsIn(p, at);
      return rate(recs.reduce((a, r) => a + (r.failed || 0), 0), recs.reduce((a, r) => a + testedCount(r), 0));
    }),
    assertionWeakening: byMonth((p) => {
      const cs = testCommits.filter((c) => inPeriod(c.date, p));
      return rate(cs.filter((c) => c.flagged).length, cs.length);
    }),
  };

  // Tests that were not reliably green inside the window, worst first: a test flaky in three
  // runs says more than one red run, and both say more than a single overall percentage.
  const unstable = new Map();
  for (const r of runRecords.filter((rec) => new Date(rec.timestamp) >= windowStart)) {
    for (const t of r.tests ?? []) {
      const key = `${t.project}\u0000${t.name}`;
      const entry = unstable.get(key) ?? { name: t.name, project: t.project, runs: 0, flaky: 0, failed: 0, last: null };
      entry.runs += 1;
      if (t.status === 'flaky') entry.flaky += 1;
      if (t.status === 'failed') entry.failed += 1;
      if (t.status === 'flaky' || t.status === 'failed') entry.last = r.timestamp;
      unstable.set(key, entry);
    }
  }
  const unstableTests = [...unstable.values()]
    .filter((t) => t.flaky + t.failed > 0)
    .sort((a, b) => (b.flaky + b.failed) - (a.flaky + a.failed) || (b.last || '').localeCompare(a.last || ''))
    .slice(0, 15);

  const flaggedCommitList = testCommits
    .filter((c) => c.flagged)
    .map((c) => ({ sha: c.sha.slice(0, 7), date: c.date, subject: c.subject }))
    .sort((a, b) => a.date - b.date);

  const latestSha = commitsAsc[commitsAsc.length - 1].sha;
  const latest = getSnapshotAt(latestSha);

  return {
    months,
    headlineMonth,
    liveMonth,
    generatedAt: now,
    metrics,
    flaggedCommitList,
    unstableTests,
    recentRuns: runRecords.slice(-RECENT_RUNS).reverse(),
    coverageRecords: coverageRecords.slice().sort((a, b) => (b.date || '').localeCompare(a.date || '') || (a.ticket || '').localeCompare(b.ticket || '')),
    navMap: latest.navMap,
    counts: {
      coverageRecords: coverageRecords.length,
      runRecords: runRecords.length,
      testCommits: testCommits.length,
      specFiles: listSpecFilesAt(latestSha).length,
    },
  };
}

// ---------------------------------------------------------------------------
// design tokens: the validated reference palette from the dataviz skill
// (references/palette.md): categorical slot 1 (blue) as accent, the fixed
// status triad for good/warning/critical, chart chrome/ink as specified.
// Typeface: IBM Plex Sans/Mono, a real engineering-tool pairing, not the
// generic Inter/Space Grotesk default.
// ---------------------------------------------------------------------------

const FONT_LINK =
  '<link rel="preconnect" href="https://fonts.googleapis.com">' +
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@400;500;600;700&family=IBM+Plex+Mono:wght@500;600;700&display=swap">';

const STYLE = `
  :root {
    color-scheme: light;
    --page: #f9f9f7; --surface: #fcfcfb; --border: rgba(11,11,11,0.10);
    --ink: #0b0b0b; --ink-2: #52514e; --ink-muted: #898781;
    --grid: #e1e0d9; --baseline: #c3c2b7;
    --accent: #2a78d6; --accent-soft: #9ec5f4;
    --series-2: #4a3aa7;
    --bar-nodata: #d8d7d1;
    --good: #0ca30c; --good-wash: #e6f5e2;
    --warning: #9a6b00; --warning-wash: #fbf0d6;
    --critical: #b3382c; --critical-wash: #fbe7e3;
    --idle-wash: #ece9e3;
  }
  @media (prefers-color-scheme: dark) {
    :root:not([data-theme="light"]) {
      color-scheme: dark;
      --page: #0d0d0d; --surface: #1a1a19; --border: rgba(255,255,255,0.10);
      --ink: #ffffff; --ink-2: #c3c2b7; --ink-muted: #898781;
      --grid: #2c2c2a; --baseline: #383835;
      --accent: #3987e5; --accent-soft: #1c5cab;
      --series-2: #9085e9;
      --bar-nodata: #333331;
      --good: #0ca30c; --good-wash: #123018;
      --warning: #fab219; --warning-wash: #3a2c0c;
      --critical: #e66767; --critical-wash: #3a1e1c;
      --idle-wash: #26251f;
    }
  }
  :root[data-theme="dark"] {
    color-scheme: dark;
    --page: #0d0d0d; --surface: #1a1a19; --border: rgba(255,255,255,0.10);
    --ink: #ffffff; --ink-2: #c3c2b7; --ink-muted: #898781;
    --grid: #2c2c2a; --baseline: #383835;
    --accent: #3987e5; --accent-soft: #1c5cab;
    --series-2: #9085e9;
    --bar-nodata: #333331;
    --good: #0ca30c; --good-wash: #123018;
    --warning: #fab219; --warning-wash: #3a2c0c;
    --critical: #e66767; --critical-wash: #3a1e1c;
    --idle-wash: #26251f;
  }
  * { box-sizing: border-box; }
  body {
    margin: 0; background: var(--page); color: var(--ink);
    font-family: "IBM Plex Sans", system-ui, -apple-system, "Segoe UI", sans-serif;
    padding: 16px 16px 40px; -webkit-font-smoothing: antialiased;
  }
  .wrap { max-width: 1120px; margin: 0 auto; }

  .masthead {
    display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between;
    gap: 12px 24px; padding: 22px 2px 18px; border-bottom: 1px solid var(--border);
  }
  .masthead-title { display: flex; flex-direction: column; gap: 6px; min-width: 0; }
  .masthead .eyebrow {
    display: inline-flex; align-items: center; gap: 7px; color: var(--accent);
    font-family: "IBM Plex Mono", ui-monospace, monospace; font-size: 0.68rem; font-weight: 600;
    text-transform: uppercase; letter-spacing: 0.1em;
  }
  .masthead .eyebrow::before {
    content: ""; width: 7px; height: 7px; border-radius: 2px; background: var(--accent); flex-shrink: 0;
  }
  .masthead h1 {
    font-size: clamp(1.6rem, 4vw, 2.1rem); font-weight: 700; margin: 0;
    letter-spacing: -0.025em; line-height: 1.05;
  }
  .masthead .tagline { margin: 0; color: var(--ink-2); font-size: 0.82rem; }
  .masthead .meta { color: var(--ink-muted); font-size: 0.76rem; }

  .glance {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 1px; background: var(--border); border: 1px solid var(--border);
    border-radius: 10px; overflow: hidden; margin: 18px 0 24px;
  }
  .glance-item { background: var(--surface); padding: 13px 16px; }
  .glance-item .num {
    font-family: "IBM Plex Mono", ui-monospace, monospace; font-weight: 600;
    font-size: 1.25rem; font-variant-numeric: tabular-nums; line-height: 1.1;
  }
  .glance-item .lbl {
    color: var(--ink-muted); font-size: 0.68rem; text-transform: uppercase;
    letter-spacing: 0.05em; margin-top: 4px;
  }

  .topnav {
    position: sticky; top: 0; z-index: 6; display: flex; align-items: center; gap: 8px;
    max-width: 1120px; margin: -16px auto 0; padding: 10px 2px;
    background: color-mix(in srgb, var(--page) 88%, transparent);
    backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px);
    border-bottom: 1px solid var(--border);
  }
  .topnav-links { display: flex; gap: 4px; overflow-x: auto; scrollbar-width: none; flex: 1; min-width: 0; }
  .topnav-links::-webkit-scrollbar { display: none; }
  .topnav a {
    color: var(--ink-2); text-decoration: none; font-size: 0.76rem; font-weight: 500;
    padding: 6px 11px; border-radius: 7px; white-space: nowrap;
  }
  .topnav a:hover { background: var(--idle-wash); color: var(--ink); }
  .topnav a[aria-current="true"] { background: var(--accent); color: #fff; }
  .group { scroll-margin-top: 64px; }

  .help-btn {
    appearance: none; display: inline-flex; align-items: center; gap: 7px; flex-shrink: 0;
    padding: 5px 13px 5px 6px; border-radius: 99px; cursor: pointer;
    border: 1px solid var(--border); background: var(--surface); color: var(--ink);
    font: 600 0.76rem "IBM Plex Sans", system-ui, sans-serif;
    box-shadow: 0 1px 2px rgba(0, 0, 0, 0.06); transition: border-color 0.12s, box-shadow 0.12s;
  }
  .help-btn:hover { border-color: var(--accent); box-shadow: 0 2px 8px rgba(42, 120, 214, 0.18); }
  .help-btn[aria-expanded="true"] { border-color: var(--accent); background: var(--accent); color: #fff; }
  .help-icon {
    display: inline-grid; place-items: center; width: 20px; height: 20px; border-radius: 50%;
    background: var(--accent); color: #fff; font-size: 0.72rem; font-weight: 700;
  }
  .help-btn[aria-expanded="true"] .help-icon { background: #fff; color: var(--accent); }

  .help-panel {
    position: absolute; top: calc(100% + 8px); right: 2px; z-index: 7;
    width: min(620px, calc(100vw - 32px)); max-height: min(72vh, 640px); overflow-y: auto;
    background: var(--surface); border: 1px solid var(--border); border-radius: 14px;
    box-shadow: 0 18px 48px rgba(0, 0, 0, 0.18), 0 2px 6px rgba(0, 0, 0, 0.08);
  }
  .help-panel[hidden] { display: none; }
  .help-head {
    position: sticky; top: 0; display: flex; align-items: center; justify-content: space-between;
    padding: 14px 18px 10px; background: var(--surface); border-bottom: 1px solid var(--grid);
  }
  .help-head h2 { margin: 0; font-size: 0.92rem; font-weight: 700; color: var(--ink); }
  .help-close {
    appearance: none; border: 0; background: transparent; color: var(--ink-muted); cursor: pointer;
    font-size: 1.3rem; line-height: 1; width: 28px; height: 28px; border-radius: 7px;
  }
  .help-close:hover { background: var(--idle-wash); color: var(--ink); }
  .help-body {
    display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 4px 24px;
    padding: 4px 18px 16px;
  }
  .help-panel h3 {
    font-size: 0.68rem; margin: 14px 0 5px; color: var(--accent); font-weight: 600;
    text-transform: uppercase; letter-spacing: 0.07em;
  }
  .help-panel p, .help-panel ol { color: var(--ink-2); font-size: 0.77rem; line-height: 1.55; margin: 0; }
  .help-panel ol { padding-left: 1.15em; }
  .help-panel li + li { margin-top: 3px; }
  .help-panel code { font-family: "IBM Plex Mono", monospace; font-size: 0.7rem; }
  .help-panel .help-foot { margin-top: 10px; color: var(--ink-muted); }

  .sr-only {
    position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden;
    clip: rect(0 0 0 0); white-space: nowrap; border: 0;
  }

  .group { margin-bottom: 28px; }
  .group-head { display: flex; align-items: baseline; gap: 10px; margin-bottom: 12px; }
  .group-head h2 {
    font-size: 0.7rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.09em;
    color: var(--accent); margin: 0; white-space: nowrap;
  }
  .group-head p { color: var(--ink-muted); margin: 0; font-size: 0.76rem; }
  .group-head::after { content: ""; flex: 1; height: 1px; background: var(--grid); }

  .card-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(258px, 1fr)); gap: 12px; }
  .card {
    background: var(--surface); border: 1px solid var(--border); border-radius: 12px;
    padding: 15px 17px 13px; display: flex; flex-direction: column; gap: 9px;
  }
  .card-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 8px; }
  .card-head h3 { font-size: 0.8rem; margin: 0; font-weight: 500; color: var(--ink-2); }

  .pill {
    display: inline-flex; align-items: center; gap: 5px; padding: 3px 8px; border-radius: 99px;
    font-size: 0.64rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.03em;
    white-space: nowrap; flex-shrink: 0;
  }
  .pill::before { content: ""; width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex-shrink: 0; }
  .pill-good { background: var(--good-wash); color: var(--good); }
  .pill-flag { background: var(--critical-wash); color: var(--critical); }
  .pill-idle { background: var(--idle-wash); color: var(--ink-muted); }

  .headline {
    font-family: "IBM Plex Mono", ui-monospace, monospace; font-size: 1.6rem; font-weight: 600;
    color: var(--ink); font-variant-numeric: tabular-nums; line-height: 1;
  }
  .headline.is-nodata {
    font-family: "IBM Plex Sans", sans-serif; font-size: 0.8rem; font-weight: 500; color: var(--ink-muted);
  }

  .meaning { color: var(--ink-2); font-size: 0.77rem; line-height: 1.45; margin: 0; }
  .period-note { color: var(--ink-muted); font-size: 0.68rem; margin: -4px 0 0; }

  .data-table-wrap {
    background: var(--surface); border: 1px solid var(--border); border-radius: 12px;
    overflow-x: auto; margin-bottom: 28px;
  }
  .data-table { width: 100%; border-collapse: collapse; font-size: 0.76rem; }
  .data-table th {
    text-align: right; font-weight: 500; color: var(--ink-muted); font-size: 0.66rem;
    text-transform: uppercase; letter-spacing: 0.04em; padding: 10px 14px; white-space: nowrap;
    border-bottom: 1px solid var(--border);
  }
  .data-table td {
    text-align: right; padding: 8px 14px; border-bottom: 1px solid var(--grid); white-space: nowrap;
    font-family: "IBM Plex Mono", ui-monospace, monospace; font-variant-numeric: tabular-nums; color: var(--ink-2);
  }
  .data-table th:first-child, .data-table td:first-child { text-align: left; font-family: inherit; }
  .data-table tr:last-child td { border-bottom: 0; }
  .data-table .sub { display: block; color: var(--ink-muted); font-size: 0.66rem; }
  .data-table td strong { color: var(--ink); }
  .data-table td.text { text-align: left; font-family: inherit; white-space: normal; }
  .data-table .st-failed { color: var(--critical); font-weight: 600; }
  .data-table .st-flaky { color: var(--warning); font-weight: 600; }
  .data-table .st-passed { color: var(--good); font-weight: 600; }
  .table-note { color: var(--ink-muted); font-size: 0.72rem; margin: 0 0 14px; }
  .sub-head { margin: 16px 0 8px; font-size: 0.8rem; font-weight: 600; color: var(--ink); }

  .chart-wrap { line-height: 0; }
  .chart { width: 100%; height: 80px; display: block; overflow: visible; }
  .bar { fill: var(--accent-soft); cursor: default; }
  .bar-current { fill: var(--accent); cursor: default; }
  .bar.bar-live { opacity: 0.4; }
  .bar.bar-loss { fill: var(--critical); }
  .chart-axis { position: relative; height: 15px; margin-top: 3px; }
  .chart-axis span {
    position: absolute; transform: translateX(-50%); white-space: nowrap; line-height: 15px;
    font-family: "IBM Plex Mono", ui-monospace, monospace; font-size: 0.62rem; color: var(--ink-muted);
  }
  .bar-nodata { fill: var(--bar-nodata); cursor: default; }
  .chart-baseline { stroke: var(--baseline); stroke-width: 1; }

  .detail {
    border-top: 1px dashed var(--grid); padding-top: 9px; font-size: 0.72rem; color: var(--ink-2);
    display: flex; flex-direction: column; gap: 6px;
  }
  .detail code {
    font-family: "IBM Plex Mono", monospace; font-size: 0.68rem; color: var(--ink-muted);
    background: var(--idle-wash); padding: 1px 4px; border-radius: 4px;
  }

  .hint { color: var(--ink-muted); font-size: 0.71rem; margin: 0; padding-top: 8px; border-top: 1px solid var(--grid); }
  .hint strong { color: var(--ink-2); font-weight: 600; }

  .tooltip {
    position: fixed; pointer-events: none; background: var(--ink); color: var(--page);
    font-family: "IBM Plex Mono", monospace; font-size: 0.68rem; padding: 4px 8px; border-radius: 5px;
    transform: translate(-50%, -135%); white-space: nowrap; opacity: 0; transition: opacity 0.08s;
    z-index: 10;
  }
  .tooltip.show { opacity: 1; }

  .page-footer { color: var(--ink-muted); font-size: 0.71rem; text-align: center; padding: 22px 0 4px; }
  .page-footer code { font-family: "IBM Plex Mono", monospace; }

  @media (max-width: 480px) {
    .masthead { flex-direction: column; align-items: flex-start; }
  }

  /* Explicit in-page theme override, independent of the host's own theme. Scoped to
     body[data-force] (not documentElement) so it never fights a theme the artifact
     viewer itself may stamp on <html>; "system" means no override, i.e. no attribute,
     falling back to the normal :root / prefers-color-scheme cascade above. */
  body[data-force="dark"] {
    color-scheme: dark;
    --page: #0d0d0d; --surface: #1a1a19; --border: rgba(255,255,255,0.10);
    --ink: #ffffff; --ink-2: #c3c2b7; --ink-muted: #898781;
    --grid: #2c2c2a; --baseline: #383835;
    --accent: #3987e5; --accent-soft: #1c5cab;
    --series-2: #9085e9;
    --bar-nodata: #333331;
    --good: #0ca30c; --good-wash: #123018;
    --warning: #fab219; --warning-wash: #3a2c0c;
    --critical: #e66767; --critical-wash: #3a1e1c;
    --idle-wash: #26251f;
  }
  body[data-force="light"] {
    color-scheme: light;
    --page: #f9f9f7; --surface: #fcfcfb; --border: rgba(11,11,11,0.10);
    --ink: #0b0b0b; --ink-2: #52514e; --ink-muted: #898781;
    --grid: #e1e0d9; --baseline: #c3c2b7;
    --accent: #2a78d6; --accent-soft: #9ec5f4;
    --series-2: #4a3aa7;
    --bar-nodata: #d8d7d1;
    --good: #0ca30c; --good-wash: #e6f5e2;
    --warning: #9a6b00; --warning-wash: #fbf0d6;
    --critical: #b3382c; --critical-wash: #fbe7e3;
    --idle-wash: #ece9e3;
  }

  .theme-switch {
    display: inline-flex; border: 1px solid var(--border); border-radius: 8px;
    overflow: hidden; flex-shrink: 0;
  }
  .theme-switch button {
    appearance: none; border: none; background: var(--surface); color: var(--ink-muted);
    padding: 5px 9px; cursor: pointer; display: flex; align-items: center; line-height: 0;
  }
  .theme-switch button + button { border-left: 1px solid var(--border); }
  .theme-switch button[aria-pressed="true"] { background: var(--accent); color: #fff; }
  .theme-switch button svg { width: 13px; height: 13px; }
  .masthead-right { display: flex; flex-direction: column; align-items: flex-end; gap: 8px; }
`;

const THEME_ICONS = {
  light: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M6.34 17.66l-1.41 1.41M19.07 4.93l-1.41 1.41"/></svg>',
  dark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
  system: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>',
};

function renderThemeSwitch() {
  const buttons = ['light', 'dark', 'system'].map((mode) =>
    `<button type="button" data-mode="${mode}" aria-label="${mode[0].toUpperCase()}${mode.slice(1)} theme" aria-pressed="${mode === 'system' ? 'true' : 'false'}">${THEME_ICONS[mode]}</button>`
  ).join('');
  return `<div class="theme-switch" role="group" aria-label="Theme">${buttons}</div>`;
}

const THEME_SCRIPT = `
<script>
(function () {
  var KEY = 'qa-dashboard-theme';
  var buttons = document.querySelectorAll('.theme-switch button');
  function apply(mode) {
    if (mode === 'light' || mode === 'dark') document.body.setAttribute('data-force', mode);
    else document.body.removeAttribute('data-force');
    buttons.forEach(function (b) { b.setAttribute('aria-pressed', b.getAttribute('data-mode') === mode ? 'true' : 'false'); });
  }
  var saved = 'system';
  try { saved = localStorage.getItem(KEY) || 'system'; } catch (e) {}
  apply(saved);
  buttons.forEach(function (b) {
    b.addEventListener('click', function () {
      var mode = b.getAttribute('data-mode');
      apply(mode);
      try { localStorage.setItem(KEY, mode); } catch (e) {}
    });
  });
})();
</script>`;

// ---------------------------------------------------------------------------
// rendering: inline SVG bar charts + a shared hover tooltip, no CDN chart lib
// ---------------------------------------------------------------------------

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function formatValue(value, unit) {
  if (unit === 'percent') return `${Math.round(value * 100)}%`;
  return String(Math.round(value * 10) / 10);
}

function formatDuration(ms) {
  const s = Math.round((ms || 0) / 1000);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  return m < 60 ? `${m}m ${s % 60}s` : `${Math.floor(m / 60)}h ${m % 60}m`;
}

function formatStamp(iso) {
  return String(iso).slice(0, 16).replace('T', ' ');
}

function headlineOf(metric, unit) {
  const h = metric.headline;
  if (!h || !h.hasData) return 'no data yet';
  return formatValue(h.value, unit);
}

function headlinePeriodNote(metric, unit) {
  const h = metric.headline;
  if (!h) return '';
  const live = metric.live && metric.live.key !== h.key
    ? ` · this month so far: ${metric.live.hasData ? formatValue(metric.live.value, unit) : 'no data yet'}`
    : '';
  return `${h.name} (${h.dates})${live}`;
}

// Mark spec: thin bars with rounded data-ends, anchored to a drawn baseline; "no data yet"
// renders as a short flat tick on the baseline, never a bar, so it can never be mistaken for
// a real zero. The headline month is the solid bar and the month in progress is faded.
function renderChart(metric, unit) {
  const series = metric.series;
  const width = 600;
  const height = 80;
  const top = 8;
  const bottom = height - 12;
  const slot = width / series.length;
  const barW = Math.max(3, Math.min(26, slot * 0.55));
  const values = series.filter((s) => s.hasData).map((s) => s.value);
  const maxVal = Math.max(unit === 'percent' ? 1 : 0.0001, ...(values.length ? values : [0]));
  const minVal = Math.min(0, ...values);
  const span = maxVal - minVal;
  const baselineY = top + (maxVal / span) * (bottom - top);
  const centers = series.map((s, i) => (i + 0.5) * slot);

  const marks = series.map((s, i) => {
    const x = (centers[i] - barW / 2).toFixed(1);
    if (!s.hasData) {
      const tip = `${s.name} (${s.dates}): no data yet`;
      return `<rect x="${x}" y="${(baselineY - 1.5).toFixed(1)}" width="${barW.toFixed(1)}" height="3" rx="1.5" class="bar-nodata" data-tip="${escapeHtml(tip)}" />`;
    }
    const h = Math.max(3, (Math.abs(s.value) / span) * (bottom - top));
    const y = (s.value < 0 ? baselineY : baselineY - h).toFixed(1);
    const isHeadline = metric.headline && s.key === metric.headline.key;
    const cls = ['bar', isHeadline ? 'bar-current' : '', s.isCurrent ? 'bar-live' : '', s.value < 0 ? 'bar-loss' : ''].filter(Boolean).join(' ');
    const tip = `${s.name} (${s.dates}): ${formatValue(s.value, unit)}${s.isCurrent ? ' (in progress)' : ''}`;
    return `<rect x="${x}" y="${y}" width="${barW.toFixed(1)}" height="${h.toFixed(1)}" rx="2" class="${cls}" data-tip="${escapeHtml(tip)}" />`;
  }).join('');

  const axis = series.map((s, i) =>
    `<span style="left:${((centers[i] / width) * 100).toFixed(2)}%">${escapeHtml(s.label.replace(/ \d{4}$/, ''))}${s.isCurrent ? ' (now)' : ''}</span>`
  ).join('');

  return `<div class="chart-wrap"><svg viewBox="0 0 ${width} ${height}" class="chart" preserveAspectRatio="none">` +
    `<line x1="0" y1="${baselineY}" x2="${width}" y2="${baselineY}" class="chart-baseline" />${marks}</svg>` +
    `<div class="chart-axis">${axis}</div></div>`;
}

function renderPill(pill) {
  if (!pill) return '';
  return `<span class="pill pill-${pill.tone}">${escapeHtml(pill.label)}</span>`;
}

// Unlike the headline, an integrity pill also reads the month in progress: a flaky run or
// an unbacked coverage claim recorded today should flag now, not when the month closes.
function integrityPill(metric, goodLabel) {
  const checked = [metric.headline, metric.live].filter((s) => s && s.hasData);
  if (!checked.length) return { tone: 'idle', label: 'no data' };
  if (checked.every((s) => s.value === 0)) return { tone: 'good', label: goodLabel };
  return { tone: 'flag', label: 'review' };
}

function assertionPill(flaggedCommitList) {
  return flaggedCommitList.length > 0
    ? { tone: 'flag', label: `${flaggedCommitList.length} flagged` }
    : { tone: 'good', label: 'clean' };
}

function truncate(s, n) {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

// The flagged commits themselves, not just a percentage: a signal nobody can act on is no
// use, so the newest few are listed to read directly.
function renderFlaggedDetail(list) {
  if (!list.length) return '<span>No commit in this window has been flagged.</span>';
  return list.slice(-3).reverse().map((c) => {
    const d = c.date.toISOString().slice(0, 10);
    return `<span><code>${escapeHtml(c.sha)}</code> ${escapeHtml(d)}: ${escapeHtml(truncate(c.subject, 64))}</span>`;
  }).join('');
}

function renderKpiCard(kpi) {
  const headline = headlineOf(kpi.metric, kpi.unit);
  const isNoData = headline === 'no data yet';
  return `
    <div class="card">
      <div class="card-head">
        <h3>${escapeHtml(kpi.name)}</h3>
        ${renderPill(kpi.pill)}
      </div>
      <div class="headline${isNoData ? ' is-nodata' : ''}">${escapeHtml(headline)}</div>
      <p class="period-note">${escapeHtml(headlinePeriodNote(kpi.metric, kpi.unit))}</p>
      <p class="meaning">${escapeHtml(kpi.meaning)}</p>
      ${renderChart(kpi.metric, kpi.unit)}
      ${kpi.detail ? `<div class="detail">${kpi.detail}</div>` : ''}
      <p class="hint"><strong>Good looks like:</strong> ${escapeHtml(kpi.good)}</p>
    </div>`;
}

function renderGroup(id, title, description, kpis, extra = '') {
  return `
    <section class="group" id="${id}">
      <div class="group-head">
        <h2>${escapeHtml(title)}</h2>
        <p>${escapeHtml(description)}</p>
      </div>
      ${kpis.length ? `<div class="card-grid">${kpis.map(renderKpiCard).join('')}</div>` : ''}
      ${extra}
    </section>`;
}

function buildKpiDefs(data) {
  const m = data.metrics;
  return {
    runs: [
      { name: 'Flaky Test Rate', unit: 'percent', metric: m.flakyRate,
        meaning: 'Share of test results that failed, then passed on retry: an unreliable result, not a proven bug.',
        good: 'Low and flat.',
        pill: integrityPill(m.flakyRate, 'stable') },
      { name: 'Failure Rate', unit: 'percent', metric: m.failureRate,
        meaning: 'Share of test results that failed on every attempt, across every recorded run that month.',
        good: 'Low, with each failure either a known issue or fixed by the next run.' },
      { name: 'Assertion-Weakening Signal Rate', unit: 'percent', metric: m.assertionWeakening,
        meaning: 'Share of commits touching tests/ that removed more checks than they added, skipped a test, or deleted one that used to check something.',
        good: 'Zero, always: any flagged commit is worth a direct look.',
        pill: assertionPill(data.flaggedCommitList),
        detail: renderFlaggedDetail(data.flaggedCommitList) },
    ],
    coverage: [
      { name: 'AC Automation Rate', unit: 'percent', metric: m.acAutomationRate,
        meaning: 'Of the acceptance criteria in coverage records dated that month, the share verified by an automated test.',
        good: 'Rising, and never read without Coverage Claim Credibility.' },
      { name: 'Coverage Claim Credibility', unit: 'percent', metric: m.credibilityFlagRate,
        meaning: 'Share of coverage records claiming more automated criteria than they list test files to back up.',
        good: 'Zero: a rising number means AC Automation Rate is inflating, not improving.',
        pill: integrityPill(m.credibilityFlagRate, 'clean') },
      { name: 'API vs UI Test Layer Split', unit: 'percent', metric: m.apiUiSplit,
        meaning: 'Share of tests hitting the API directly rather than driving the UI, at month end.',
        good: 'API share rising as criteria that need no browser move to the cheaper layer.' },
      { name: 'Nav Map Verified Ratio', unit: 'percent', metric: m.navVerified,
        meaning: 'Of the flows documented in the nav map, the share proven by a passing test, at month end.',
        good: 'Trending up; new flows verified soon after they are captured.' },
    ],
  };
}

const HOW_TO_READ = [
  'Flaky Test Rate: can a green run be trusted right now.',
  'Failure Rate: how often the suite reports a real red.',
  'Assertion-Weakening Signal Rate: is a test getting quietly hollowed out to force green.',
  'AC Automation Rate: criteria automated versus still manual, from docs/coverage.',
  'Coverage Claim Credibility: does a claimed "automated" criterion have a test file behind it.',
  'API vs UI Test Layer Split: how much coverage runs on the cheap, stable layer.',
  'Nav Map Verified Ratio: how much of the shared click-path map is proven, not just written down.',
];

function renderHelp() {
  return `
  <div class="help-panel" id="help" role="dialog" aria-label="How to read this dashboard" hidden>
    <div class="help-head">
      <h2>How to read this dashboard</h2>
      <button type="button" class="help-close" aria-label="Close help" data-close-help>&times;</button>
    </div>
    <div class="help-body">
      <div>
        <h3>Months</h3>
        <p>Every chart has one bar per calendar month (UTC), the last ${MONTHS} including this one.
        Card headlines read the last completed month; the month in progress is the faded bar and the
        "so far" note. Set <code>QA_DASHBOARD_MONTHS</code> to widen or narrow the window.</p>
        <h3>Where the numbers come from</h3>
        <p>Run metrics come from <code>docs/runs/*.json</code> (one per <code>playwright test</code>
        invocation). Coverage metrics come from <code>docs/coverage/*.json</code>, by each record's
        <code>date</code>. The layer split and nav map ratio are read from git at each month's end.
        A tick on the baseline means no data, never a measured zero.</p>
      </div>
      <div>
        <h3>What each metric answers</h3>
        <ol>${HOW_TO_READ.map((l) => `<li>${escapeHtml(l)}</li>`).join('')}</ol>
      </div>
    </div>
  </div>`;
}

const NAV_LINKS = [['runs', 'Runs'], ['unstable', 'Unstable tests'], ['coverage', 'Coverage']];

// The Help panel lives inside the sticky nav, so it opens under the Help button wherever
// the page is scrolled to.
function renderNav() {
  const links = NAV_LINKS.map(([id, label]) => `<a href="#${id}" data-nav="${id}">${escapeHtml(label)}</a>`).join('');
  return `<nav class="topnav" aria-label="Dashboard sections"><div class="topnav-links">${links}</div>` +
    '<button type="button" class="help-btn" aria-controls="help" aria-expanded="false" data-toggle-help>' +
    '<span class="help-icon" aria-hidden="true">?</span>Help</button>' +
    `${renderHelp()}</nav>`;
}

const NAV_SCRIPT = `
<script>
(function () {
  var help = document.getElementById('help');
  var btn = document.querySelector('[data-toggle-help]');
  function setHelp(open) {
    if (!help || !btn) return;
    help.hidden = !open;
    btn.setAttribute('aria-expanded', open ? 'true' : 'false');
  }
  if (btn) btn.addEventListener('click', function (e) { e.stopPropagation(); setHelp(help.hidden); });
  document.querySelectorAll('[data-close-help]').forEach(function (b) {
    b.addEventListener('click', function () { setHelp(false); btn.focus(); });
  });
  document.addEventListener('click', function (e) {
    if (help && !help.hidden && !help.contains(e.target)) setHelp(false);
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && help && !help.hidden) { setHelp(false); btn.focus(); }
  });
  // Highlight the last section whose top has scrolled under the nav; at the very bottom of
  // the page, the last section, which may be too short to ever reach the top.
  var links = [];
  document.querySelectorAll('[data-nav]').forEach(function (a) {
    var el = document.getElementById(a.getAttribute('data-nav'));
    if (el) links.push({ a: a, el: el });
  });
  function update() {
    var current = links[0];
    var atBottom = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
    links.forEach(function (l) { if (l.el.getBoundingClientRect().top <= 90) current = l; });
    if (atBottom && links.length) current = links[links.length - 1];
    links.forEach(function (l) {
      if (l === current) l.a.setAttribute('aria-current', 'true');
      else l.a.removeAttribute('aria-current');
    });
  }
  window.addEventListener('scroll', update, { passive: true });
  update();
})();
</script>`;

function runOutcome(r) {
  if (r.interrupted) return { cls: 'st-flaky', label: 'interrupted' };
  if (r.failed) return { cls: 'st-failed', label: 'failed' };
  if (r.flaky) return { cls: 'st-flaky', label: 'flaky' };
  return { cls: 'st-passed', label: 'passed' };
}

function renderRunsTable(runs) {
  if (!runs.length) return '<p class="table-note">No run records in docs/runs yet. Every <code>npx playwright test</code> writes one.</p>';
  const body = runs.map((r) => {
    const out = runOutcome(r);
    const where = [r.testEnv, r.baseHost].filter(Boolean).join(' · ');
    const how = [r.profile, r.browser, r.fullRun ? 'full run' : ''].filter(Boolean).join(' · ');
    return `<tr><td><strong>${escapeHtml(formatStamp(r.timestamp))}</strong><span class="sub">${escapeHtml((r.commit || 'no commit').slice(0, 7))}</span></td>` +
      `<td class="text">${escapeHtml(where || '-')}<span class="sub">${escapeHtml(how)}</span></td>` +
      `<td class="${out.cls}">${out.label}</td><td>${r.passed || 0}</td><td>${r.failed || 0}</td><td>${r.flaky || 0}</td>` +
      `<td>${r.skipped || 0}</td><td>${formatDuration(r.duration)}</td></tr>`;
  }).join('');
  return `
    <div class="data-table-wrap">
      <table class="data-table">
        <thead><tr><th>Run (UTC)</th><th>Env</th><th>Result</th><th>Passed</th><th>Failed</th><th>Flaky</th><th>Skipped</th><th>Duration</th></tr></thead>
        <tbody>${body}</tbody>
      </table>
    </div>`;
}

function renderUnstableTable(tests) {
  if (!tests.length) return '<p class="table-note">No test failed or went flaky in a recorded run in this window.</p>';
  const body = tests.map((t) =>
    `<tr><td class="text">${escapeHtml(t.name)}<span class="sub">${escapeHtml(t.project || '')}</span></td>` +
    `<td class="st-flaky">${t.flaky}</td><td class="st-failed">${t.failed}</td><td>${t.runs}</td>` +
    `<td>${escapeHtml(t.last ? formatStamp(t.last) : '-')}</td></tr>`
  ).join('');
  return `
    <div class="data-table-wrap">
      <table class="data-table">
        <thead><tr><th>Test</th><th>Flaky</th><th>Failed</th><th>Runs</th><th>Last bad run (UTC)</th></tr></thead>
        <tbody>${body}</tbody>
      </table>
    </div>`;
}

function renderCoverageTable(records) {
  if (!records.length) return '<p class="table-note">No coverage records in docs/coverage yet.</p>';
  const body = records.map((r) => {
    const tests = Array.isArray(r.tests) ? r.tests : [];
    const flag = isUnbacked(r) ? ' <span class="pill pill-flag">unbacked</span>' : '';
    return `<tr><td><strong>${escapeHtml(r.ticket || r.file)}</strong>${flag}<span class="sub">${escapeHtml(r.engineer || '')}</span></td>` +
      `<td>${escapeHtml(r.date || '-')}</td><td>${Number(r.ac_automated) || 0} / ${Number(r.ac_total) || 0}</td>` +
      `<td>${Number(r.ac_manual) || 0}</td><td class="text">${tests.map((t) => `<code>${escapeHtml(t.file)}</code>`).join(' ') || '-'}</td></tr>`;
  }).join('');
  return `
    <div class="data-table-wrap">
      <table class="data-table">
        <thead><tr><th>Ticket</th><th>Date</th><th>Automated</th><th>Manual</th><th>Tests</th></tr></thead>
        <tbody>${body}</tbody>
      </table>
    </div>`;
}

function renderGlance(data) {
  const last = data.recentRuns[0];
  const items = [
    { num: String(data.counts.specFiles), lbl: 'Spec files' },
    { num: String(data.counts.runRecords), lbl: 'Runs recorded' },
    { num: last ? runOutcome(last).label : '-', lbl: 'Latest run' },
    { num: String(data.counts.coverageRecords), lbl: 'Coverage records' },
    { num: `${data.navMap.verified}/${data.navMap.total}`, lbl: 'Nav-map flows verified' },
  ];
  return `<div class="glance">${items.map((it) =>
    `<div class="glance-item"><div class="num">${escapeHtml(it.num)}</div><div class="lbl">${escapeHtml(it.lbl)}</div></div>`
  ).join('')}</div>`;
}

const TOOLTIP_SCRIPT = `
<div class="tooltip" id="qa-tt"></div>
<script>
(function () {
  var tt = document.getElementById('qa-tt');
  if (!tt) return;
  document.addEventListener('pointerover', function (e) {
    var el = e.target.closest && e.target.closest('[data-tip]');
    if (!el) return;
    tt.textContent = el.getAttribute('data-tip');
    tt.classList.add('show');
  });
  document.addEventListener('pointermove', function (e) {
    if (!tt.classList.contains('show')) return;
    tt.style.left = e.clientX + 'px';
    tt.style.top = e.clientY + 'px';
  });
  document.addEventListener('pointerout', function (e) {
    if (e.target.closest && e.target.closest('[data-tip]')) tt.classList.remove('show');
  });
})();
</script>`;

// Shared by both the local standalone file and the Artifact fragment, so the two
// never drift apart: only the wrapper around this differs.
function buildPageParts(data) {
  const groups = buildKpiDefs(data);
  const generated = data.generatedAt.toISOString().slice(0, 16).replace('T', ' ');
  const appName = source().name;

  const title = '<title>QA Dashboard</title>';
  const style = `<style>${STYLE}</style>`;
  const body = `
${renderNav()}
<div class="wrap">
  <div class="masthead">
    <div class="masthead-title">
      <span class="eyebrow">${escapeHtml(appName)} &middot; Playwright suite</span>
      <h1>QA Dashboard</h1>
      <p class="tagline">Run history, flaky and failing tests, and automated coverage, month by month.</p>
    </div>
    <div class="masthead-right">
      ${renderThemeSwitch()}
      <div class="meta">${escapeHtml(formatDay(data.months[0].start))} to today &middot; generated ${escapeHtml(generated)} UTC</div>
    </div>
  </div>

  ${renderGlance(data)}

  ${renderGroup('runs', 'Runs', 'Can the team trust what this suite reports?', groups.runs,
    `<h3 class="sub-head">Latest ${data.recentRuns.length} runs</h3>${renderRunsTable(data.recentRuns)}`)}
  ${renderGroup('unstable', 'Unstable tests', 'Tests that failed or needed a retry in a recorded run inside this window, worst first.', [],
    renderUnstableTable(data.unstableTests))}
  ${renderGroup('coverage', 'Coverage', 'How much of each ticket is under automated test, and is the claim backed?', groups.coverage,
    `<h3 class="sub-head">Coverage records</h3>${renderCoverageTable(data.coverageRecords)}`)}

  <div class="page-footer">
    Built from <code>docs/runs</code>, <code>docs/coverage</code>, <code>${escapeHtml(NAV_MAP_INDEX)}</code> (and <code>${escapeHtml(NAV_MAP_DIR)}/</code>) and git history at <code>${escapeHtml(REF)}</code>.
  </div>
</div>
${TOOLTIP_SCRIPT}
${THEME_SCRIPT}
${NAV_SCRIPT}`;

  return { headExtra: FONT_LINK, title, style, body };
}

function renderArtifactFragment(data) {
  const { headExtra, title, style, body } = buildPageParts(data);
  return `${headExtra}\n${title}\n${style}\n${body}`;
}

function renderFullDocument(data) {
  const { headExtra, title, style, body } = buildPageParts(data);
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
${headExtra}
${title}
${style}
</head>
<body>
${body}
</body>
</html>
`;
}

// ---------------------------------------------------------------------------
// open in the default browser: cross-platform, no bash-only syntax
// ---------------------------------------------------------------------------

function openInBrowser(filePath) {
  if (process.platform === 'darwin') {
    spawnSync('open', [filePath], { shell: process.platform === 'win32' });
  } else if (process.platform === 'win32') {
    // `start` is a cmd builtin, not an executable, and needs an empty title arg so it
    // doesn't treat a quoted path as the window title.
    spawnSync('cmd', ['/c', 'start', '', filePath], { shell: true });
  } else {
    spawnSync('xdg-open', [filePath], { shell: process.platform === 'win32' });
  }
}

// ---------------------------------------------------------------------------
// main: only runs when this file is executed directly (`npm run dashboard`),
// not when another script imports its functions.
// ---------------------------------------------------------------------------

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const data = buildDashboardData();
  const html = renderFullDocument(data);

  const output = source().outputPath;
  fs.mkdirSync(path.dirname(output), { recursive: true });
  fs.writeFileSync(output, html);

  info.log(`[dashboard] wrote ${source().app.display(output)}`);
  info.log(
    `[dashboard] ${data.counts.coverageRecords} coverage record(s), ${data.counts.runRecords} run record(s), ` +
      `${data.counts.testCommits} commit(s) touching tests/ in the last ${MONTHS} month(s)`
  );
  if (data.flaggedCommitList.length) {
    info.log('[dashboard] assertion-weakening signal flagged:');
    for (const c of data.flaggedCommitList) {
      info.log(`  ${c.sha} ${c.date.toISOString()}: ${c.subject}`);
    }
  }

  // Open it only for a person at a terminal: on a CI runner, or when a script or agent runs the
  // command (no TTY), the file is the output and a browser window would be noise.
  if (!process.env.CI && process.stdout.isTTY) openInBrowser(output);
}

export { buildDashboardData, renderFullDocument, renderArtifactFragment };
// Shared look for any sibling page, so it never drifts from this one.
export { FONT_LINK, STYLE, TOOLTIP_SCRIPT, THEME_SCRIPT, renderThemeSwitch, escapeHtml, openInBrowser };
