# docs/nav-map/

How to reach each screen of this app, split so a reader opens one area, never the whole map.

| Path | What it is |
|---|---|
| [`../nav-map.md`](../nav-map.md) | The index: read it first; one row per sub-map |
| `_environment.md` | Environment-wide quirks |
| `_auth.md` | Login, OTP, sessions |
| `_api.md` | API endpoints the tests use |
| `<area>.md` | The flows (`#### flow: <name>`) of one app area, and links to its screens |
| `screens/<screen>/page.md` | A screen manual: what each `#id` callout on the screenshot does |
| `screens/<screen>/images/` | The annotated screenshot |

Rules: a flow lives in exactly one sub-map; a sub-map stays under 400 lines; screen manuals are
generated (`npm run manuals`), never edited; a screen link is `screens/<screen>/page.md`. This
README is not a sub-map.
