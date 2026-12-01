# LLMs MUST READ: instructions for every AI agent in this repository

Read this file before doing anything else. It is named `AGENTS.md` because that exact name is
what ChatGPT Codex (and other agents) load automatically; do not rename it. Claude Code reads
`CLAUDE.md` directly; every other agent MUST follow this file.

## The rules are the same for every agent

1. Read [`CLAUDE.md`](CLAUDE.md) before doing anything. It is the authoritative rule set for
   this repository: layout, commands, app and layer isolation, engineering rules, nav map, run
   records. Everything in it applies to you exactly as written. Where it says "Claude", read
   "the agent".
2. The QA workflow is the `qa-playwright` skill:
   [`.claude/skills/qa-playwright/SKILL.md`](.claude/skills/qa-playwright/SKILL.md). Claude
   Code loads it automatically; you MUST read it yourself, in full, before starting any of:
   - a Jira ticket key with a request to test, QA, verify or re-test it;
   - writing, updating or extending tests;
   - "test this application", or an app name or URL with no ticket (its "Exploration
     workflow");
   - anything about test plans, coverage, the nav map, screen manuals or Playwright.
3. Open a file under `.claude/skills/qa-playwright/references/` only when `SKILL.md` tells you
   to, at the step it names.

## Differences for agents other than Claude Code

- There is no Skill tool: "invoke the skill" means read `SKILL.md` and follow it step by step.
- Reading Jira tickets needs a Jira (Atlassian) MCP server configured in your agent. Without
  one, ask the engineer to paste the ticket; NEVER guess acceptance criteria.
- Run every test through the app's npm scripts (`npm run <script> -w apps/<application-name>`),
  NEVER `npx playwright test`. On Windows a direct run can fail with "did not expect
  test.describe() to be called here".
- NEVER ask for, read or type a password. Credentials go in the app's gitignored env file,
  filled by the engineer.
