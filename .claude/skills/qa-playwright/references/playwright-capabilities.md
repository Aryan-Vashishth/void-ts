# Playwright capabilities: pick your defaults

A menu of what Playwright offers, so the team can decide what to turn on rather than inherit
whatever a config file happened to say. Marked **[on]**, **[off]**, or **[available]** for the
current config.

Feature availability moves with the Playwright version. Check `npx playwright --version`
against the docs before relying on anything marked recent.

---

## 1. Evidence capture: what you get to look at afterwards

### Trace viewer **[on in standard, retain-on-failure in fast]**
The big one. A trace records **every action with a DOM snapshot before and after**, plus
the network log, console output, test source, and timing. Opening a trace is the closest
thing to having watched a human do it: you can scrub the timeline and inspect the DOM at any
step.

```
trace: 'on'                 // every test, always
trace: 'retain-on-failure'  // keep only when a test fails
trace: 'on-first-retry'     // record only on the retry
trace: 'off'
```

**Recommendation:** `'on'` for QA local runs, where traces are reviewed routinely. The cost is
real (tens of MB per test and a noticeable slowdown), so sweeps and CI use
`'retain-on-failure'`. The profile picks it, so nobody has to choose once for everyone.

### Screenshots **[on failure]**
```
screenshot: 'on' | 'only-on-failure' | 'off'
```
Automatic end-of-test capture. Traces already contain full DOM snapshots at every step,
which is strictly more useful than an end-state screenshot, so leave this at
`only-on-failure`.

### Video **[on failure in standard]**
```
video: 'on' | 'retain-on-failure' | 'on-first-retry' | 'off'
```
A real screen recording. Good for sharing with a developer or attaching to a Jira bug
where a trace is too technical for the audience. Heavier than traces.

### Test steps **[available, worth adopting]**
```ts
await test.step('submit the order', async () => { ... });
```
Groups actions into named blocks in the trace and report. Makes a trace readable by
someone who did not write the test.

---

## 2. Watching it run

### UI Mode **[available, usually what you actually want]**
```bash
npm run test:watch -w apps/<app>
```
An interactive runner: pick tests from a sidebar, watch them execute, time-travel through
each step, see the DOM at any point, and a locator picker that highlights elements as you
hover. A better answer than a headed browser for "I want to see what's being tested."

### Headed browser **[off by default]**
```bash
npm run test:headed -w apps/<app>
```
Real visible browser window, slowed by `QA_SLOWMO` (ms between actions). Without slow motion
a headed run is too fast to learn anything from.

### Debug mode **[available]**
```bash
npm run test:headed -w apps/<app> -- <spec>:<line> --project=<project> --debug
```
Playwright's `--debug` option opens the Inspector: step through action by action, with a live
locator explorer. For when a test is failing and you don't know why. There is no separate
debug script.

### Codegen **[available, used for the nav map]**
```bash
npm run codegen -w apps/<app>
npm run codegen -w apps/<app> -- --load-storage=<persona>
npm run auth:adhoc -w apps/<app>          # codegen with --save-storage=adhoc
```
Records clicks into code as you go. `--save-storage` is how a QA engineer logs in with their
own account without a password entering a chat or a file. `void codegen`
(`frameworks/web-automation/scripts/codegen.mjs`) opens the app's `BASE_URL` from
`env/.env.<TEST_ENV>` and resolves a bare `--save-storage`/`--load-storage` slot name to
`apps/<app>/playwright/.auth/<TEST_ENV>/<slot>.json`.

---

## 3. Assertions and test styles

- **Web-first assertions** **[on]**: `expect(locator).toBeVisible()` auto-retries until
  the condition holds or times out. This is what removes fixed waits.
- **Soft assertions** **[available]**: `expect.soft(...)` records a failure but keeps
  going, so one test reports every broken criterion rather than stopping at the first.
- **Visual comparison** **[off]**: `expect(page).toHaveScreenshot()` pixel-diffs against
  a committed baseline. Powerful and high-maintenance: on a shared environment with changing
  data, expect false failures. Leave off until a specific need appears.
- **Aria snapshots** **[available]**: snapshot the accessibility tree instead of pixels.
  More stable than screenshot diffing. Locator discovery and `saveAriaSnapshot`
  (`frameworks/web-automation/utils/helpers/ariaSnapshot.ts`) read one region's tree with it.
- **API testing** **[on]**: the API layer (`tests/api/`) runs with the `request` fixture only:
  an HTTP client with the project's `baseURL` and the persona's session. No browser.

---

## 4. Control over the environment

- **Network interception** **[available]**: `page.route()` to stub or abort a response.
  Lets you test error handling without breaking a real service: force a 500 and check the UI
  degrades properly.
- **HAR record and replay** **[available]**: record traffic, then replay it for a fully
  deterministic run. An option if data volatility becomes the main source of flakiness.
- **Clock control** **[available]**: `page.clock` to fast-forward or pin time. Relevant for
  expiry, session timeout, and scheduled behaviour.
- **Emulation** **[partly on]**: timezone (`QA_TIMEZONE`, default `UTC`), locale, geolocation,
  colour scheme, permissions, viewport. Pinning the timezone makes date-boundary behaviour
  reproducible on any laptop; set it to the zone your users or servers live in if date bugs
  matter.
- **Browsers** **[chromium; chrome or edge via `QA_BROWSER`]**: firefox and webkit are also
  supported. Adding browsers multiplies runtime; add one only for a real cross-browser bug.
- **Mobile emulation** **[off]**: device presets with touch and viewport.

---

## 5. Running and organising

- **Parallelism** **[on]**: `fullyParallel`, `workers: n`. Requires tests not to depend on
  each other, which is already a rule.
- **Retries** **[1 local, 2 CI]**: a retry distinguishes a genuine failure from a blip.
  Retries also hide flakiness; the run record marks a pass-on-retry as `flaky`.
- **Tags and grep** **[available]**: tag tests `@smoke`, `@slow`, then `--grep @smoke`.
  `npm run test:smoke -w apps/<app>` runs the `@smoke` subset; adopt it early so there is a
  fast subset to run after every deploy.
- **Annotations** **[available]**: `test.skip`, `test.fixme`, `test.slow`, and conditional
  skips. Use `test.fixme` for a confirmed bug rather than deleting the test: it stays visible
  in the report as outstanding work.
- **Projects and dependencies** **[on]**: one project per layer and persona (`ui:user`), each
  depending on `setup` (the login); built by `defineAppConfig`.
- **Fixtures** **[available]**: custom fixtures for shared setup, e.g. "a record in a given
  state" as a reusable fixture rather than copy-pasted setup.
- **Sharding** **[available]**: `--shard=1/4` splits a suite across CI machines.

---

## 6. Reporting

Built-in reporters: `list`, `line`, `dot`, `html`, `json`, `junit`, `blob`, `github`.
Multiple can run at once. A new one goes in the `reporter` list of
`frameworks/web-automation/config/defineAppConfig.ts`, **before** the run recorder, NEVER with
`--reporter` on the command line (that replaces the config's reporters and drops the run
record).

- **html** **[on]**: the report QA reads, with traces and screenshots embedded.
  `npm run report -w apps/<app>` serves it on localhost.
- **run recorder** **[on]**: `frameworks/web-automation/scripts/run-recorder.mjs` writes
  `apps/<app>/docs/runs/<stamp>.json` after every real run and archives failed or flaky
  artifacts.
- **junit**: XML for CI test-result integrations.
- **blob**: for merging reports from sharded CI runs.
- **Attachments** **[available]**: attach files to a test result so they show up in the
  report, e.g. a generated record id or an API response for QA to read.

---

## The three run profiles

Rather than asking QA to choose from the above every time, the config exposes three
profiles via `QA_PROFILE`. The skill defaults to `standard` and mentions the others once.

| Profile | Command | Browser | Trace | Video | For |
|---|---|---|---|---|---|
| **watch** | `npm run test:watch -w apps/<app>` | UI Mode | on | off | "I want to see what it's doing" |
| **standard** *(default)* | `npm run test -w apps/<app>` | headless | on | on failure | Normal ticket testing |
| **fast** | `npm run test:fast -w apps/<app>` | headless | on failure | off | Full regression sweeps |

`watch` uses UI Mode rather than a headed browser because a headed run is too fast to
learn from. For a visible window: `npm run test:headed -w apps/<app>`, which adds `slowMo`.
Profiles are defined in `frameworks/web-automation/config/defineAppConfig.ts` (`RUN_PROFILES`).
