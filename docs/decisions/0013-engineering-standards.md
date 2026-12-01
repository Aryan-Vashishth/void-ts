# 0013. Engineering standards: readable, nothing hardcoded, managed packages

**Status:** Accepted (2026-11-30). Examples exception superseded by 0020.

## Context
The platform is meant to stay clean and readable for years, tests included, while most
changes come from LLM sessions. void's audits record what erodes that: one word with several
meanings ("Context" five, "Profile" three, D8-D12), app-specific selectors in framework code
(Angular `app-loader` in its WaitUtils), deprecated code with no deletion trigger, docs that
claim more than the code backs.

## Decision
**Readability**
- Names say what a thing is in the domain (`SetCheckedAction`, `LocatorRegistryError`); no
  abbreviations, no `Manager`/`Util` grab-bags.
- One concept per word. `profile` already means a run profile (`QA_PROFILE`: watch, standard,
  fast); per-action execution settings, if ever added, are called a **policy**, never a
  profile.
- Small classes with one reason to change; a comment explains why, not what.
- Tests read as specifications: titles state the behaviour, one behaviour per test, fakes are
  small named classes (`RecordingContext`, `FakeLocator`), not inline mocks.

**Nothing hardcoded**
- Environment data (URLs, users, records) comes from env files through `requireEnv`, never a
  literal or a fallback. Framework code contains no app-specific selector or wait.
- Locators live only in registries (element API) or page objects (POM), never in specs.
- Tunables (timeouts, limits) are named constants or config, not magic numbers in logic.
- Exception: the public demo examples (`tests/examples/`) name their demo site; they are
  opt-in and deletable.

**Package management**
- npm with the committed `package-lock.json`; CI installs with `npm ci`.
- Node version declared in `package.json` `engines`.
- Runtime dependencies are pinned exactly (`@void.01/advanced-logger`); dev tooling uses caret
  ranges, locked by the lockfile. Every dependency must be in active use (void ADR-004).
- Internal reusable code is published as its own package (as advanced-logger is) rather than
  copied between repos.

**Every change**
- Ships with unit tests for new framework behaviour (`npm run test:unit`).
- Passes `npm run typecheck`, `npm run locators -- --check` and `npm run test:unit`.
- Updates the ADRs, `ARCHITECTURE.md` and the `qa-playwright` skill when it changes how code
  is written or laid out (0001).

## Consequences
Reviewable, checkable rules instead of taste. The full list a session works from is
`.claude/skills/qa-playwright/references/engineering-rules.md`.
