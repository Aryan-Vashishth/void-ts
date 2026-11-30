# 0012. Logging at every level through advanced-logger

**Status:** Accepted (2026-11-30)

## Context
Debuggability is the framework's main value, and void found generic log lines useless
(void ADR-005). It also found failures hidden by logging: a click that limped through four
fallback strategies logging only at DEBUG, and booleans that swallowed exceptions.
`@void.01/advanced-logger` already provides levels (`debug`, `info`, `warn`, `error`), action
categories (`click`, `input`, `checkbox`, `clear`, `dropdown`, `navigate`, `result`,
`failed`, ...), tables, trees and per-run trace files.

## Decision
- `@void.01/advanced-logger` is the only logger; `console.*` is banned (enforced, 0003).
- Use the category that names the act (`info.checkbox`, not `info.click`, for a checkbox), so
  a run log reads as what the user did.
- Levels:
  - `debug`: mechanics a maintainer needs: resolved locators, step starts, files loaded.
  - `info`: what a user did and what was read (results masked when secret).
  - `warn`: something degraded but continuing (a fallback taken, a skipped persona).
  - `error`: a failure, naming the step, before it propagates. Never swallow it afterwards.
- Interactions log through `PlaywrightHelper`; the runtime (`VoidApp`) logs steps and
  failures; framework internals log at debug.
- Values that may be secret are masked before they reach any level.
- If the logger lacks something the framework needs, it is added in the advanced-logger repo
  and published, then the pinned version here is bumped; no local workaround.

## Consequences
A failed run's log names the failing step and what came before it, and a quiet run stays
readable at info. New code is reviewed for the right category and level.
