# bin/

`void.cjs`: the `void` command. Apps call it from their npm scripts; run `void` with no command
for the list. `void test` starts Playwright's test runner after aligning the Windows drive-letter
case with the framework link (otherwise `@playwright/test` loads twice). Every test run MUST go
through it, via the app's npm scripts.
