# Nav map: SauceDemo

The index of SauceDemo's nav map. Open only the sub-map you need. Format and rules:
`.claude/skills/qa-playwright/references/nav-map-template.md`.

Every flow carries a status: **`unverified`** (captured, no passing test cites it yet) or
**`verified`** (a passing run is cited).

## Sub-maps

| File | Covers |
|---|---|
| [`_environment.md`](nav-map/_environment.md) | Environment-wide quirks |
| [`_auth.md`](nav-map/_auth.md) | Signing in (public demo accounts, no saved sessions) |
| [`shop.md`](nav-map/shop.md) | Sign-in screen, product list, cart badge, sorting, side menu |

## Screens

`docs/nav-map/screens/` holds generated screen manuals (`npm run manuals`); each area file
links its screens.
