# Test plans

A confirmed test plan worth keeping beyond its session (the step 2 table of the `qa-playwright`
skill: scenario, persona, precondition, action, observable outcome, layer) goes in
`apps/<app>/docs/test-plans/<TICKET>-<short-topic>.md`, e.g.
`apps/orders/docs/test-plans/PROJ-123-order-resubmit.md`. Save one only when the engineer asks
for it. A plan records intent and the manual-only list; the specs and
`apps/<app>/docs/coverage/<TICKET>.json` remain the source of truth for what is automated.
