# 0005. Elements describe; actions execute; policy is never on a capability

**Status:** Accepted (2026-11-30)

## Context
void put execution policy ("safe" hook profiles) on capability interfaces (`plan/done/01`,
phase 4), then had to reverse it a phase later: two actions from one capability (click vs
double-click) need different policies, and the capability layer ended up importing hooks and
profiles. The same audit (domain-model D1, O6) found capabilities that manufactured and ran
actions, an elements/actions import cycle.

## Decision
- An element (`core/elements/`) is a description: its page, path, roles, parameters and which
  actions it allows. It never executes and never imports the runtime (enforced, 0003).
- A capability method only constructs an action or query value. Execution is the action's own
  `perform()` (0004), driven by the runtime.
- Execution policy (waits for an app loader, retries, highlighting) never goes on a capability
  factory. When the framework needs per-action policy, it goes on the action class or in one
  place around `VoidApp.run()`, and app-specific waits call `utils/wait/wait.ts` rather than
  re-implementing it. Until a real app needs such a hook, none is built (void's stability
  rule; Playwright's actionability checks already cover what void's SAFE profiles did).
- `core/actions/` may import element types (`import type`) but no element values, so there is
  no runtime cycle.

## Consequences
Capabilities stay small and declarative. The first app that needs "wait for the spinner after
this click" adds a hook seam at the action or runner level, recorded as a new decision.
