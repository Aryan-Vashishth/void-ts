# config/

Every app's Playwright config.

| File | What it is |
|---|---|
| `defineAppConfig.ts` | `defineAppConfig({ root: __dirname })`: names the app, loads its env, builds one project per layer and persona, sets reporters (the run recorder last) |
| `TestLayer.ts` | The test layers: `ui`, `api` (no browser), `manuals` (opt-in, `QA_MANUALS=1`); each layer's folder and npm script |

Projects are `<layer>:<persona>` (`ui:user`, `api:admin`), or `<layer>` when an app declares no
personas. A new layer is one `TestLayer` entry plus a `tests/<layer>/` folder in the app.
