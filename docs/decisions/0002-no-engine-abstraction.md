# 0002. Playwright directly; no engine abstraction

**Status:** Accepted (2026-11-30)

## Context
void wraps its browser driver behind `UIEngine` (void ADR-007) so the engine could be swapped.
Its plans `done/03` (engine decoupling), `done/04` (core utils) and most of `done/06` (runtime
redesign, I4-I7) exist only to make that abstraction honest after Selenium types leaked into
startup, context, utilities and the DSL. After all of it void still has exactly one engine;
the Playwright engine never went beyond a commented-out case. void's own stability rule
("architecture should emerge from repeated requirements, not anticipated ones",
`contributing/architecture-rules.md`) argues against building one before a second engine
exists.

## Decision
- void-ts uses Playwright's `Page` and `Locator` directly. There is no engine interface,
  registry or factory.
- All user-style interaction still goes through one gateway, `core/runtime/PlaywrightHelper.ts`
  (logging, masking, highlighting), which is the part of void's ADR-007 that pays for itself.
- Revisit only when a second engine is a real requirement, with this record superseded.

## Consequences
No adapter layer to maintain, and Playwright's auto-waiting, actionability checks and
retrying `expect` are used as-is. A second engine would need its own version of void's
initiative 03; that is the bet this record makes.
