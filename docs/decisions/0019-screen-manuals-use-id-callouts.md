# 0019. Screen manuals use #id callouts and one page.md per screen

**Status:** Accepted (2026-12-01). Supersedes the numbered badges and file layout of 0015; the
rest of 0015 (generated from page definitions, `describedAs()`, opt-in manuals) stands.

## Context
Numbered badges change when an element is added, so "click 3" in a ticket goes stale. A
badge drawn on the element hides what it points at. Screenshots and legends side by side in one
folder become hard to browse.

## Decision
- Each element on the screen gets a callout. A callout is a red outline on the element, a
  `#id` badge placed outside it and joined by a leader line, and the element's name beside the
  badge.
- The `#id` is the shortest kebab-case tail of the element's path that no other element of the
  page shares (`#login-button`, or `#header-buttons-save` when two are named SAVE). It is stable
  across regenerations (`CalloutIds`).
- `CalloutLayout` places each callout above, below, right or left of its element: the first side
  that stays on the page and overlaps no element and no other callout.
- Layout per screen: `apps/<app>/docs/nav-map/screens/<screen>/page.md` (table of `#id`,
  element, type, what it does; then the elements not on this screen and why), and the image in
  `apps/<app>/docs/nav-map/screens/<screen>/images/<screen>.png`.
- A missing description renders as **MISSING** in page.md. Fix it in the page definition and
  regenerate.

## Consequences
A `#id` can be cited in tickets, nav-map entries and conversations, and still means the same
element after the screen changes. Placement is approximate (text widths are estimated), so a
very dense screen can still crowd. Capture a region (`{ region }`) for those.
