# 0009. Every written snapshot is masked

**Status:** Accepted (2026-11-30)

## Context
Playwright's `ariaSnapshot()` prints textbox values as they are, password fields included.
`saveAriaSnapshot` masked them, but locator discovery wrote the raw snapshot into its report,
so running discovery on a filled login form put the password into `test-results/`, the
archive and `.locator-discovery/`. void's region-snapshot plan (`plan/draft/11`) put masking
inside the snapshot path itself for the same reason.

## Decision
- `core/locators/maskSecrets.ts` is the only way to read a snapshot that will be written:
  `readAriaSnapshot(region)` returns `{ raw, masked }`.
- `raw` is used only in memory (parsing, matching); anything written to a file, report or log
  uses `masked`.
- Masked: values of password inputs in the region, and values (4+ chars) of env vars whose
  names look secret (`PASSWORD|SECRET|_KEY|TOKEN`), both raw and YAML-escaped, longest first.

## Consequences
A new snapshot writer must go through `readAriaSnapshot`; a reviewer rejects a direct
`ariaSnapshot()` whose result reaches disk. Covered by `tests/unit/locators.spec.ts`.
