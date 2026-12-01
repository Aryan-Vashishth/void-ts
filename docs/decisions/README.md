# Architecture decisions

One file per decision that shapes the framework: what was decided, why, and what it costs. A
decision is recorded when it is made, in the same change as the code, so the reason survives
the people and the session that made it. Several of these were learned from void (the Java
framework void-ts descends from, `Aryan-vashishth/void`), which paid for them late; each such
record names the void document it comes from.

**When to write one:** a new boundary or rule; a new package or layer; choosing one design
over a reasonable alternative; deliberately departing from void or from an earlier record.
Not for bug fixes or anything the code already says plainly.

**How:** copy the template below to `NNNN-short-title.md` (next number), set `Status:
Accepted`, add it to the index. To change a decision, write a new record that supersedes the
old one and set the old one's status to `Superseded by NNNN`; never rewrite history.

## Index

| # | Decision | Status |
|---|---|---|
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-no-engine-abstraction.md) | Playwright directly; no engine abstraction | Accepted |
| [0003](0003-boundaries-enforced-by-tests.md) | Architecture boundaries are enforced by unit tests | Accepted; paths superseded by 0020 |
| [0004](0004-behaviour-lives-on-classes.md) | Behaviour lives on classes: no switch on a kind | Accepted |
| [0005](0005-elements-describe-actions-execute.md) | Elements describe; actions execute; policy is never on a capability | Accepted |
| [0006](0006-single-execution-path.md) | One execution path: run and read | Accepted; open question settled by 0020 |
| [0007](0007-locator-strategies-open-and-strict.md) | Locator strategies are an open set and fail loudly | Accepted |
| [0008](0008-named-framework-errors.md) | Named framework errors | Accepted |
| [0009](0009-secrets-masked-in-written-snapshots.md) | Every written snapshot is masked | Accepted |
| [0010](0010-unit-tests-run-offline.md) | Unit tests run offline | Accepted; paths superseded by 0016 |
| [0011](0011-registry-sync-preserves-comments.md) | Registry sync preserves hand-written comments | Accepted |
| [0012](0012-logging-at-every-level.md) | Logging at every level through advanced-logger | Accepted |
| [0013](0013-engineering-standards.md) | Engineering standards: readable, nothing hardcoded, managed packages | Accepted; examples exception superseded by 0020 |
| [0014](0014-nav-map-is-an-index.md) | The nav map is an index of per-area sub-maps | Accepted; location superseded by 0016 |
| [0015](0015-screen-manuals.md) | Screen manuals are generated from page definitions | Accepted; layout superseded by 0019 |
| [0016](0016-one-package-per-application.md) | One package per application under test | Accepted; framework location superseded by 0021 |
| [0017](0017-test-layers-are-isolated.md) | Test layers are isolated | Accepted |
| [0018](0018-verified-run-commands.md) | Every recorded run command is verified | Accepted |
| [0019](0019-screen-manuals-use-id-callouts.md) | Screen manuals use #id callouts and one page.md per screen | Accepted |
| [0020](0020-element-pages-for-new-screens.md) | New screens are element pages; the login form is a page object | Accepted |
| [0021](0021-frameworks-folder.md) | Frameworks live under frameworks/, named for what they automate | Accepted |

## Template

```markdown
# NNNN. <Decision, as a statement>

**Status:** Accepted (YYYY-MM-DD)

## Context
What forces the decision: the problem, the constraint, what void learned (with its document).

## Decision
What we do, stated as rules a reviewer can check.

## Consequences
What it costs, what it rules out, what to watch. Where it is enforced (a test, a check).
```
