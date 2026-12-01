# 0015. Screen manuals are generated from page definitions

**Status:** Accepted (2026-11-30). Numbered badges and file layout superseded by 0019.

## Context
A flow entry says how to reach a screen; nothing showed what is on it. People (and LLM
sessions) new to an area need what a product manual gives: a screenshot with numbered
components and a description of what each does. Hand-made manuals go stale with every UI
change, and hand-drawn annotations can't be regenerated.

## Decision
- An element says what it does where it is declared: `clickable().describedAs('...')` in the
  page definition. The description is part of the element value (copied, never mutated).
- `ScreenManual` (`utils/manual/`) captures a screen in a given state: it locates every element
  of a page definition through the registry, draws a numbered badge and outline on each one on
  screen (lists badged at their first match), screenshots (full page or a region), removes the
  overlay, and writes `docs/nav-map/screens/<screen>.png` plus `<screen>.md`, a legend of
  number, element, type and description (`ScreenLegend`). Elements not on the screen are listed
  with the reason (not rendered, hidden, parameterized, no locator yet).
- A legend is generated, never edited: change the description in the page definition and
  regenerate. A missing description shows as a prompt to add one.
- Manual specs are tagged `@manual` and run only with `npm run manuals` (`QA_MANUALS=1`), so an
  ordinary run never rewrites docs. The area's nav sub-map links its screens.
- Only framework failures (`VoidError`: no value yet, unfilled template) count as "absent";
  any other error propagates.

## Consequences
Manuals stay current by rerunning one command, and descriptions live next to the code that
uses the element. The element API is required (page objects have no element list to number).
Screenshots are binary files in git: capture the screens people need, not every state.
