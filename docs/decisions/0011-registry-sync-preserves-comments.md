# 0011. Registry sync preserves hand-written comments

**Status:** Accepted (2026-11-30)

## Context
`npm run locators` regenerated each `locators.properties` from the page definition and
dropped any comment written beside a locator: why it is scoped, which ticket asks for a test
id. void's sync (`plan/done/02`, phase 6) appended new keys and never touched existing lines.

## Decision
- `core/locators/properties.ts` parses into a `PropertiesFile`: the comment lines directly
  above a key (no blank line between) belong to that key.
- Sync writes each key's comments back above it wherever the key moves, orphans included.
- The generated header and `# --- <section> ---` markers are regenerated, not kept as comments.
- Keys stay in page-definition order (the file mirrors the page), which is where void-ts
  intentionally differs from void's append-only merge.

## Consequences
A comment is safe as long as it sits directly above its key. A free-floating comment block
(separated by a blank line) is not attached to anything and is dropped; the file header says
so implicitly by being regenerated.
