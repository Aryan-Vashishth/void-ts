# core/actions/

What a test does with elements, as values. An element creates an action or query; a flow is a
list of actions; `app.run()` / `app.read()` execute them.

| File | What it is |
|---|---|
| `Action.ts` | `Action` (abstract `perform`), `ElementAction`, `ActionContext` |
| `elementActions.ts` | One class per element action: Click, Hover, Type, Append, Clear, Press, SetChecked, SelectNative, SelectOption |
| `pageActions.ts` | `NavigateAction` and `navigateTo()` |
| `queries.ts` | One class per query: Text, AllTexts, Count, Visible, Checked, Attribute |
| `index.ts` | Public surface, including `flow()` |

Rule: a new kind of action or query is a new class here that performs or reads itself. The
runtime NEVER switches on a kind.
