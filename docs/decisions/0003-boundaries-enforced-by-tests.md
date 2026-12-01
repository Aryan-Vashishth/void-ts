# 0003. Architecture boundaries are enforced by unit tests

**Status:** Accepted (2026-11-30). Paths superseded by 0020.

## Context
void's domain-model audit (2026-07, finding D17) found that invariants "enforced by grep and
review" had slipped in 18 files. Its fix was the ratchet: one ArchUnit test per boundary,
each shown to fail when the boundary is broken, never loosened afterwards
(`contributing/architecture-rules.md`). Separately void found `core.utils` depending on
everything (D6); void-ts had the start of the same problem (`core/runtime/VoidApp.ts`
importing `PlaywrightHelper` from `utils/`).

## Decision
- Each boundary is a rule in `tests/unit/architecture.spec.ts`, first shown to catch a
  violation in a synthetic file, then checked against the real tree. Current rules:
  - `core/` never imports `utils/`, `pages/`, `fixtures/`, `tests/` or `scripts/`;
  - `core/elements/` never imports `core/runtime/`;
  - `core/locators/` never imports `core/runtime/` or `core/actions/`;
  - no `console.*` call anywhere (decision 0012).
- A new boundary gets a rule in the same change that establishes it. A rule is never relaxed
  to make a change pass; the change is reshaped instead, or a superseding record explains why.
- `PlaywrightHelper` moved to `core/runtime/`: it has no dependencies and is the execution
  gateway for page objects and the element API alike.

## Consequences
Boundaries fail `npm run test:unit` (and CI) the moment they are crossed, not in review.
The checks are import-path based: a dynamic `require` with a computed path would evade them,
which is acceptable because nothing in the codebase does that.
