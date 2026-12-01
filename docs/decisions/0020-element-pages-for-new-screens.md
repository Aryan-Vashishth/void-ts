# 0020. New screens are element pages; the login form is a page object

**Status:** Accepted (2026-12-01). Settles the open question of 0006. Supersedes the
pre-workspace details of 0003, 0010 and 0013 listed below.

## Context
0006 left open whether page objects or the element API is canonical for new specs. The
exploration workflow ("test this application") needs one answer: discovery, screen manuals and
the locator registry all work only with element pages. The login flow is different: the
framework drives it through the `LoginForm` interface, which a page object implements.

Three earlier records also cite paths that no longer exist since 0016.

## Decision
- Every new screen is an element page (`apps/<app>/pages/elements/<area>/<Page>.ts`, created by
  discovery, locators in `pages/locators/<Page>/`). Specs act on it through `app`.
- The sign-in screen is a page object, `apps/<app>/pages/appPages/LoginPage.ts`, implementing
  `LoginForm`. A new page object for any other screen is NOT added; existing ones stay until
  their screen is migrated to an element page.
- Element pages live in an area folder (`pages/elements/<area>/`), the same area name as the
  screen's nav sub-map (`docs/nav-map/<area>.md`).

Superseded details of earlier records:
- 0003: the boundary rules now live in `packages/framework/tests/unit/architecture.spec.ts`
  and also cover apps and layers (0016, 0017).
- 0010: there is no `QA_OFFLINE`; the framework package has its own Playwright config with only
  the unit project, so `npm run test:unit` never loads an app.
- 0013: the "public demo examples name their demo site" exception is gone. The demo is now
  `apps/saucedemo`, whose URL and demo account live in its env file like any app's.

## Consequences
One way to add a screen, which discovery, manuals and the registry all support. Page-object code
shrinks to sign-in. The ticket workflow and the exploration workflow write the same kind of page.
