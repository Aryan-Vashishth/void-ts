# 0007. Locator strategies are an open set and fail loudly

**Status:** Accepted (2026-11-30)

## Context
A registry value without a known prefix was treated as CSS, so a typo (`testId=save`,
`lable="Email"`) passed `npm run locators -- --check` and failed only at runtime, with a
selector error that hid the typo. void's I7 audit found the same bug (`class=foo` silently
became CSS), and its ADR-023 opened `LocatorStrategy` from a closed enum so adding one did not
mean editing core. void's ranked most dangerous blocker was a closed vocabulary with a silent
fallback (D18: `ActionCapability.UNKNOWN`).

## Decision
- Each strategy is a `LocatorStrategy` class that recognises its own syntax; `STRATEGIES` in
  `core/locators/strategy.ts` is the ordered list (first match wins).
- CSS is the explicit last entry. It accepts `css=...` and any value no other strategy
  claimed, except a `word=` start: that is never valid CSS, so it throws
  `LocatorSyntaxError` naming the known prefixes.
- `npm run locators -- --check` parses every value, so a bad prefix fails CI.

## Consequences
A mistyped prefix is caught at sync/check time with a message that names the fix. A new
strategy is two small classes and one list entry.
