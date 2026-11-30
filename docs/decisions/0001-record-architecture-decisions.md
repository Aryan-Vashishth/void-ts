# 0001. Record architecture decisions

**Status:** Accepted (2026-11-30)

## Context
void-ts is meant to stay readable for years and is changed mostly through LLM sessions that do
not remember earlier ones. A rule that exists only in a session transcript is lost when the
session ends, and the next session may "fix" a deliberate choice back. void kept 24 ADRs and
its audits show the cost where it didn't: decisions re-litigated, indexes drifting from the
code (`docs/README.md` listing 17 ADRs when 24 existed).

## Decision
- Every architectural decision is written to `docs/decisions/NNNN-*.md` in the same change as
  the code, using the template in `docs/decisions/README.md`.
- Records are never rewritten: a changed decision is a new record that supersedes the old.
- The index in `docs/decisions/README.md` is updated in the same change.
- The `qa-playwright` skill's engineering rules
  (`.claude/skills/qa-playwright/references/engineering-rules.md`) and `ARCHITECTURE.md` are
  updated in the same change when a decision alters how code is written or laid out.

## Consequences
A few minutes per decision. In return a reviewer or a new session can find why the code is
shaped as it is, and a departure from void is visibly deliberate.
