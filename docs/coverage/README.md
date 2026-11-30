# Coverage records

One JSON file per ticket, written by the `qa-playwright` skill at handoff (see
`.claude/skills/qa-playwright/SKILL.md`). Feeds the QA dashboard (`npm run dashboard`)
and is checked by `npm run check`.

## Filename

`docs/coverage/<TICKET>.json`, e.g. `docs/coverage/ABC-123.json`. One file per ticket;
re-testing the same ticket in a later session overwrites it rather than creating a second
file, since the coverage snapshot is meant to reflect the ticket's current state, not its
history.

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
  ]
}
```

- `ticket`: the tracker key, uppercase, matching the branch name (`ABC-123-short-title`).
  `npm run check` looks for Jira-style keys (`ABC-123`) unless `QA_TICKET_PATTERN` sets
  another regex.
- `date`: ISO date (`YYYY-MM-DD`) of the newest run record the counts rest on. When a
  later run re-verifies the ticket, bump it; a `date` older than the code it describes reads
  as current when it isn't. The dashboard files the record under this date's month.
- `engineer`: whoever ran the session, as they'd want to appear in attribution.
- `ac_total`: total acceptance criteria on the ticket, from the confirmed test plan, not a
  guess.
- `ac_automated`: of those, how many now have a passing automated test that asserts the
  whole criterion, as the persona the criterion names, and would fail if the behaviour
  broke. A `test.fixme`, a skipped test, a proxy check, or a criterion with an unchecked
  part (a DB value, a visual, a persona that wasn't run) counts as manual.
- `ac_manual`: of those, how many are pushed to manual and why (the "still needs manual
  testing" list from the coverage table). `ac_automated + ac_manual` must equal `ac_total`;
  `npm run check` fails a record where it doesn't.
- `tests`: every test file touched or added for this ticket, each tagged with its layer.
  `layer` is `"api"` or `"ui"`, matching the layer chosen for each criterion, not the test's
  file path. A record whose `tests` lists fewer files than `ac_automated` shows on the
  dashboard as an unbacked claim.
- `notes` (optional): one or two sentences a reader of the counts needs: a criterion that is
  only exercised on some environments, or one deliberately not asserted and why. The counts
  are what the dashboard reads; this is what keeps them honest. It describes the current
  state, not the session's history: rewrite it on each update rather than appending.

## Why this exists

Without it, which acceptance criteria got automated and which were pushed to manual lives
only in the transcript of whichever session tested the ticket, and vanishes with it. These
records are what the dashboard's coverage metrics (AC Automation Rate, Coverage Claim
Credibility) are computed from.
