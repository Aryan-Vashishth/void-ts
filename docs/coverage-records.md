# Coverage records

One JSON file per ticket, per app, written by the `qa-playwright` skill at hand-off (step 9).
`npm run check` validates it; `npm run dashboard -w apps/<app>` reads it.

## File

`apps/<app>/docs/coverage/<TICKET>.json`, e.g. `apps/orders/docs/coverage/ABC-123.json`. One
file per ticket. A re-test of the same ticket overwrites it: the record is the ticket's current
state, not its history.

## Schema

```json
{
  "ticket": "ABC-123",
  "date": "2026-09-21",
  "engineer": "Jane Doe",
  "ac_total": 4,
  "ac_automated": 3,
  "ac_manual": 1,
  "tests": [
    { "layer": "api", "file": "tests/api/orders.spec.ts" },
    { "layer": "ui", "file": "tests/ui/checkout.spec.ts" }
  ],
  "notes": "AC4 needs a 1-hour wait: manual."
}
```

| Field | Rule |
|---|---|
| `ticket` | The tracker key, uppercase. `npm run check` matches Jira-style keys (`ABC-123`) unless `QA_TICKET_PATTERN` sets another regex. |
| `date` | ISO date of the newest run record the counts rest on. Bump it when a later run re-verifies the ticket; `npm run check` warns when it is older than the newest run of its tests. The dashboard files the record under this month. |
| `engineer` | Whoever ran the session. |
| `ac_total` | Acceptance criteria on the ticket, from the confirmed test plan. |
| `ac_automated` | Criteria with a passing test that asserts the whole criterion, as the persona it names, and fails if the behaviour breaks. A `test.fixme`, a skipped test, a proxy check, or a criterion with an unchecked part is manual. |
| `ac_manual` | The rest. `ac_automated + ac_manual` MUST equal `ac_total`; `npm run check` fails it otherwise. |
| `tests` | Every spec touched or added for the ticket. `file` is app-relative (`tests/ui/x.spec.ts`) and MUST exist in the commit. `layer` is `"api"` or `"ui"`, the layer chosen for the criterion. |
| `notes` | Optional. One or two sentences on the current state (a criterion asserted only on some environments, one deliberately not asserted and why). Rewrite it on each update; never append history. |

A record listing fewer `tests` than `ac_automated` shows on the dashboard as an unbacked claim.
