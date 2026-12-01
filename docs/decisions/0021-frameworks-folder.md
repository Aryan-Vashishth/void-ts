# 0021. Frameworks live under frameworks/, named for what they automate

**Status:** Accepted (2026-12-01). Supersedes the framework's location and name in 0016 and in
every earlier record that cites `packages/framework` or `@void-ts/framework`.

## Context
The repository has one framework today, for web UI and API automation through Playwright. Others
may follow (for example mobile). A single `packages/framework` / `@void-ts/framework` leaves no
room for a second one, and "framework" alone does not say what it automates.

## Decision
- Frameworks live under `frameworks/<name>/`; workspaces are `frameworks/*` and `apps/*`.
- The current framework is `frameworks/web-automation/`, package `@void-ts/web-automation`.
  Apps import it as `@void-ts/web-automation/...`.
- A framework's folder name and its package name are the same word.
- Earlier records are not rewritten: read `packages/framework` there as
  `frameworks/web-automation`, and `@void-ts/framework` as `@void-ts/web-automation`.

## Consequences
A second framework is a sibling folder with its own package, README and rules. Apps declare
which framework they depend on in their `package.json`.
