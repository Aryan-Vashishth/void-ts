# 0004. Behaviour lives on classes: no switch on a kind

**Status:** Accepted (2026-11-30)

## Context
`VoidApp.execute()` and `VoidApp.read()` switched on an action's `kind` string, and
`toLocator()` switched on a strategy name. Adding an action or strategy meant editing a
central function, the pattern void removed twice: action ownership (void ADR-013 "capabilities
describe, actions execute", ADR-014 "concrete actions over anonymous lambdas") and the OOP
remediation (`plan/done/05`, violations P1-P11: instanceof chains, switch on a type string,
order-dependent dispatch). void's audits also show where central dispatch hides bugs: an
order-sensitive `instanceof` chain (`MultiSelectable` had to be checked before `Selectable`).

## Decision
Strict OOP for framework code:
- A varying behaviour is a method on a class hierarchy, chosen by polymorphism. No `switch`,
  `if` chain or lookup on a kind/type/strategy string to pick behaviour.
- Actions (`core/actions/elementActions.ts`, `pageActions.ts`) and queries
  (`core/actions/queries.ts`) are classes that perform/read themselves.
- Locator strategies and steps (`core/locators/strategy.ts`) are classes; `STRATEGIES` is an
  ordered list, not a switch.
- Metadata (`capability`, roles) describes; it never selects behaviour.
- Adding a kind of action, query or strategy is a new class (plus its registration in one
  list where order matters). The runtime does not change.

Allowed: a `switch` over values that are data, not types (e.g. mapping a capability to the ARIA
roles that can stand behind it in `discover.ts`), and TypeScript discriminated unions in
plain data records that carry no behaviour.

## Consequences
More, smaller files; each action is readable on its own and testable in isolation with a
recording context (`tests/unit/actions.spec.ts`). A reviewer rejects a new `switch` on a kind.
