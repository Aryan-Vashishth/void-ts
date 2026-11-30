# 0008. Named framework errors

**Status:** Accepted (2026-11-30)

## Context
void had no custom exception types: every framework failure was a bare runtime exception,
indistinguishable from an app or test failure (exception-handling audit, 2026-07). Its JSON
locator reader cached a parse failure as "not found" for the whole process, with no log. In
void-ts a malformed `locators.json` surfaced as a bare `SyntaxError` with no file name.

## Decision
- `core/errors.ts` defines `VoidError` and one subclass per failure family:
  `LocatorRegistryError`, `LocatorSyntaxError`, `LocatorTemplateError`. New families add a
  subclass there.
- Every message names the file and key involved and the command that fixes it.
- A wrapped failure keeps the original as `cause`.
- A failure is never cached and never turned into a default value: a malformed registry file
  is re-read on the next call; a selector error is never reported as "not visible".

## Consequences
A test or a reader can tell a framework failure from an app failure by type. Messages are
part of the contract and covered by unit tests (`tests/unit/registry.spec.ts`).
