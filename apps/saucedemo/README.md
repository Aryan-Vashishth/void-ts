# @apps/saucedemo

The working example application: [SauceDemo](https://www.saucedemo.com), a public demo shop. It
shows the element API, isolated test layers, generated screen manuals and verified run commands
in a real app. Its demo account is public (`env/env.dev.example`), so it declares no personas and
signs in inside its flows.

| Path | What it is |
|---|---|
| `app.config.cjs` | Name `saucedemo`, no personas |
| `env/` | `settings.env` (committed), `env.dev.example` (copy to `.env.dev`) |
| `pages/elements/shop/` | Element pages of the shop area: `SauceLoginPage`, `SauceProductsPage`, `CartPage` |
| `pages/locators/` | Their locator registries |
| `fixtures/` | `ui.ts` (UI test base), `envData.ts` (demo account accessors) |
| `helpers/ShopFlows.ts` | Reusable flows: open sign-in, sign in, sign in as the standard user |
| `tests/ui/` | `shop.spec.ts` (sign-in, products, menu), `cart.spec.ts` (cart) |
| `tests/manuals/` | Screen manual specs (`npm run manuals`) |
| [`docs/nav-map.md`](docs/nav-map.md) | Nav map index |
| [`docs/run-commands.md`](docs/run-commands.md) | Verified copy-paste commands for every test |

## Run

From the repository root (first time: `cp apps/saucedemo/env/env.dev.example apps/saucedemo/env/.env.dev`):

```bash
npm run test:fast -w apps/saucedemo
npm run manuals -w apps/saucedemo
npm run commands -w apps/saucedemo
```
