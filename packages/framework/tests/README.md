# tests/

The framework's own tests. Run with `npm run test:unit` from the repository root: offline, no
browser, no app.

| Path | What it checks |
|---|---|
| `unit/architecture.spec.ts` | Import boundaries: framework vs apps, app vs app, layer isolation, no `console.*` |
| `unit/docLinks.spec.ts` | Every relative link in every app's docs resolves |
| `unit/navMap.spec.ts` | The nav map's layout, and that every app's map is navigable |
| `unit/*.spec.ts` | One file per framework area: actions, locators, registry, screen manuals, run commands, scaffolding, READMEs |
| `types/element-api.typecheck.ts` | The element API's compile-time contract (`npm run typecheck`) |
