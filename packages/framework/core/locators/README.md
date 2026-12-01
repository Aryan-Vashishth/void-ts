# core/locators/

Where elements are. Locator values live in each app's `pages/locators/<Page>/locators.properties`
(edited) and `locators.json` (generated, read at runtime), never in code.

| File | What it is |
|---|---|
| `registry.ts` | Reads the current app's `locators.json`; `LocatorRegistry.value(element, role)` |
| `strategy.ts` | The value grammar (`role=`, `label=`, `testid=`, XPath, CSS, ` >> `): strategy and step classes |
| `properties.ts` | The `.properties` format, keeping each key's comments |
| `sync.ts` | Keeps a page's registry in step with its definition (`void locators`) |
| `pages.ts` | Loads the current app's page definitions |
| `discover.ts`, `ariaTree.ts` | Fills registry values from a live page's accessibility tree (`void discover`) |
| `maskSecrets.ts` | The only way to read a snapshot that will be written: masks passwords and secrets |
