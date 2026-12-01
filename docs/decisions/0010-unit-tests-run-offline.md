# 0010. Unit tests run offline

**Status:** Accepted (2026-11-30). Paths superseded by 0016 and 0020: unit tests are the framework package's, run with `npm run test:unit` from the root, and need no app at all.

## Context
`playwright.config.ts` loaded `env/.env.<TEST_ENV>` and required `BASE_URL` for every run, so
`npm run test:unit` failed on a fresh clone although the unit tests touch no app. void had the
same coupling (bootstrap required `driver.properties`, audit C4) and fixed it late, with a
session-model redesign (ADR-022).

## Decision
- `npm run test:unit` sets `QA_OFFLINE=1`. Offline, the config loads no env file, registers no
  persona, setup or examples project, and runs only the `unit` project.
- Unit tests never need a browser, an app, credentials or the network.
- CI runs `npm run test:unit` right after typecheck and the locator check, before a browser is
  installed or secrets are written.

## Consequences
A framework regression fails in seconds, in CI's first steps, and anyone can run the unit
tests straight after `npm ci`. A unit test that needs env data belongs in an app project.
