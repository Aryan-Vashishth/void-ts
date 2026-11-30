# Acceptance criteria template: for product

## Why this exists

QA generates automated tests directly from the acceptance criteria on a ticket. That means AC
quality translates straight into test coverage. A vague criterion produces either no test or,
worse, a test asserting the wrong thing, which passes and hides a real bug.

You do **not** need to write click-by-click steps. Navigation lives in a shared map QA
maintains, so "when a user creates an order" is enough: the map knows the path.

What you do need to be specific about is three things: **who** it happens as, **what data
state** it starts from, and **what exactly is observable** afterwards.

---

## The template

Paste this into the ticket description.

```markdown
## Context
One or two sentences: who this is for and what problem it solves.

## Personas affected
user | admin | <other roles>
(If behaviour differs by persona, say how. If a persona should NOT see the change, say so:
that is a test too.)

## Preconditions
The data state this starts from. Be concrete about statuses and record types.
e.g. "An order in status = Returned, created by the same user."

## Acceptance criteria

AC1: <short name>
  Given <starting state>
  When  <the user action>
  Then  <the specific observable outcome>

AC2: <short name> [manual-only: reason]
  Given ...
  When  ...
  Then  ...

## Notes
Context the team needs that isn't itself a testable criterion: rationale, citations,
background on why a rule exists. Optional; omit if there's nothing here.

## Out of scope
What this ticket explicitly does not change. Stops QA testing things you never touched.

## Named flows involved
Flow names from the nav map, if you know them. Optional; QA will fill these.
e.g. create-order, edit-profile
```

---

## Notes vs. Out of scope vs. manual-only

Three different things get confused for each other. Keep them separate:

- **`## Notes`** is for real context that isn't a criterion at all: a compliance citation,
  background on why a rule exists, a link to the source of a requirement. If it can't be
  written as Given/When/Then, it doesn't belong in the numbered ACs.
- **`## Out of scope`** is for things this ticket does not touch. It tells QA not to test
  them.
- **`[manual-only: reason]`** tags an AC that *is* a real, in-scope criterion, but that
  Playwright can't assert inline, usually because it requires an impractical wait (e.g. a
  1-hour token expiry) or an external or config check. Put the reason inline so QA verifies
  it manually or against config, instead of guessing why the AC produced no test.

## What "specific and observable" means

The `Then` clause is where tickets usually fall down. Compare:

**Too vague: cannot be tested**
> Then the order is saved correctly and the user sees confirmation.

"Correctly" is not a value. "Confirmation" is not an element. A test written from this
either asserts nothing meaningful or guesses.

**Specific: becomes a test directly**
> Then an order number in the form ORD-NNNNNN is displayed,
> and status = Submitted,
> and the order appears in the user's orders list.

---

## Worked example

```markdown
## Context
Users currently have no way to correct an order that was sent back, so they create a
duplicate. This adds resubmission on Returned orders.

## Personas affected
user: gains a Resubmit action.
admin: no change to their view.

## Preconditions
An order in status = Returned, owned by the acting user.

## Acceptance criteria

AC1: Resubmit is available on Returned
  Given an order in status = Returned
  When  the user opens the order
  Then  a Resubmit action is visible and enabled

AC2: Resubmit is not available on any other status
  Given an order in Draft, Submitted, Approved, or Cancelled
  When  the user opens the order
  Then  no Resubmit action is present

AC3: Resubmitting moves the order forward
  Given a Returned order with the flagged field corrected
  When  the user resubmits
  Then  status = Submitted
  And   the same order number is retained (no new order is created)

AC4: The return reason is preserved
  Given a Returned order carrying a return reason
  When  the user resubmits
  Then  the original return reason remains visible in the order history

AC5: Resubmission links expire after 1 hour [manual-only: Playwright can't wait 1h inline]
  Given a user has generated a resubmit link
  When  1 hour has passed without resubmitting
  Then  the link is rejected as expired

## Notes
The 1-hour expiry in AC5 follows the team's session-timeout policy, so don't shorten it
without checking that policy.

## Out of scope
Bulk resubmit. Resubmission through the mobile app.

## Named flows involved
resubmit-returned-order
```

That ticket generates four automated tests with no follow-up questions, plus AC5 flagged
for manual or config verification instead of guesswork. AC2 in particular is the kind of
negative case that rarely gets tested manually and is nearly free to automate.

---

## Things worth stating explicitly, because they get missed

- **Which status.** "An order" is ambiguous when there are many statuses. Name the one you
  mean.
- **Which field, when two look alike.** If a record has more than one status or name field,
  say which one your change touches. Never write them as if they were the same field.
- **Negative cases.** Who should *not* see this, and where it should *not* appear. Cheap
  to automate, and it is where permission and visibility bugs hide.
- **Field limits.** Character caps, required vs optional, allowed values. Boundary tests
  are almost free once the limit is written down.
- **Email.** If the change sends mail, say what and to whom. QA verifies against a test
  inbox.

---

## Quick self-check before you hand the ticket over

- [ ] Every `Then` names a specific value, element, or state: no "correctly" or "as
      expected"
- [ ] Preconditions name an actual status or record type
- [ ] At least one negative case
- [ ] Out of scope is filled in
- [ ] If two similar fields are involved, it is clear which one
- [ ] Rationale or background that isn't itself testable is in `## Notes`, not stuffed
      into an AC
- [ ] Any in-scope AC that Playwright can't assert inline is tagged `[manual-only: reason]`
