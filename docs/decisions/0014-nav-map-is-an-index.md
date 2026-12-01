# 0014. The nav map is an index of per-area sub-maps

**Status:** Accepted (2026-11-30). Location superseded by 0016: each app has its own map at `apps/<app>/docs/nav-map.md` + `nav-map/`.

## Context
`docs/nav-map.md` was one file that every session appended to. It grows with every captured
flow, and an LLM session had to grep a file headed for tens of thousands of lines, with merge
conflicts concentrated in one place. Reading only "the part you need" depended on every reader
grepping carefully.

## Decision
- `docs/nav-map.md` is only the index: statuses, how to look things up, and one row per
  sub-map with what it covers. It stays at the same path so existing references keep working.
- Flows live in `docs/nav-map/<area>.md`, one file per app area, named after the app's own
  section (kebab-case). Cross-cutting content has its own files: `_environment.md` (quirks),
  `_auth.md` (login, OTP, sessions), `_api.md` (endpoints).
- A flow lives in exactly one file. A sub-map over 400 lines is split into narrower areas.
- Screen manuals (0015) live in `docs/nav-map/screens/` and are linked from their area file.
- `scripts/nav-map.cjs` (`NavMap`) is the one reader of the layout, used by `npm run check`
  and the dashboard, including at past git revisions.

Enforced: `npm run check` fails a flow that disappeared or is defined twice and warns on an
oversized sub-map; `tests/unit/navMap.spec.ts` fails when a sub-map is missing from the index,
a flow is duplicated, or a sub-map is over the limit.

## Consequences
A session opens the index (a few dozen lines) and one area file instead of the whole map.
Conflicts spread across files. Moving a flow between files is allowed; losing one is not.
