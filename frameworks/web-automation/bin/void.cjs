#!/usr/bin/env node
'use strict';
/**
 * `void <command>`: the framework's tooling, run for the app in the current folder (an app's npm
 * scripts run in apps/<app>/) or for the repository. Apps call these by name, never by path:
 *
 *   void test [playwright test options]              run the app's tests
 *   void locators [--check|--prune|--print <Page>]   sync the app's locator registry
 *   void discover --url <path> --fill <Page> ...     fill registry values from the live page
 *   void codegen [--load-storage=<persona>]          Playwright codegen against the app's BASE_URL
 *   void commands [<spec>...] [--grep <title>]       verify and record per-test run commands
 *   void dashboard                                   the app's QA dashboard
 *   void check [--body <file>]                       the pre-PR check, for every app (repository)
 *   void new-app <name>                              scaffold apps/<name> from templates/app
 *
 * TypeScript commands run through tsx; .mjs ones through Node. Exit code is the command's.
 */
const path = require('node:path');
const { spawnSync } = require('node:child_process');

class Command {
  constructor(name, script, summary) {
    this.name = name;
    this.script = path.join(__dirname, '..', 'scripts', script);
    this.summary = summary;
  }

  /** Node arguments that load the script: TypeScript through tsx's loader, ESM/CJS as-is. */
  nodeArgs() {
    return this.script.endsWith('.ts') ? ['--import', 'tsx', this.script] : [this.script];
  }

  run(args) {
    const result = spawnSync(process.execPath, [...this.nodeArgs(), ...args], { stdio: 'inherit', env: loggerEnv() });
    return result.status ?? 1;
  }
}

/**
 * The logger reads VOID_LOG_CONFIG. Default: the app's own logger.config.ts when the current
 * folder has one, else the framework's shared one, by absolute path, so plain-Node commands load
 * it without resolving a package name.
 */
function loggerEnv() {
  const fs = require('node:fs');
  const own = path.join(process.cwd(), 'logger.config.ts');
  const shared = path.join(__dirname, '..', 'logger.config.ts');
  return { ...process.env, VOID_LOG_CONFIG: process.env.VOID_LOG_CONFIG || (fs.existsSync(own) ? own : shared) };
}

/** `void test`: Playwright's test runner, started from the normalised working directory. */
class PlaywrightCommand extends Command {
  constructor() {
    super('test', '', "run the app's tests (every playwright test option works)");
  }
  nodeArgs() {
    return [require.resolve('@playwright/test/cli', { paths: [process.cwd()] }), 'test'];
  }
}

/**
 * Windows: one drive-letter case for this process and every child. The framework is a workspace
 * link (a junction) whose stored target keeps the drive-letter case npm happened to see at
 * install (d:\ or D:\). Node loads framework files under that case and resolves
 * @playwright/test from there, while specs load under the working directory's case. Node caches
 * modules by exact path, so a mismatch loads @playwright/test twice and Playwright refuses the
 * spec's test.describe() ("did not expect test.describe() to be called here"). Adopting the
 * link's case for the working directory makes every path agree.
 */
function adoptFrameworkDriveCase() {
  if (process.platform !== 'win32') return;
  const framework = require.resolve('@void-ts/web-automation/package.json', { paths: [process.cwd()] });
  const drive = framework.slice(0, 2);
  const cwd = process.cwd();
  if (cwd.slice(0, 2).toLowerCase() === drive.toLowerCase()) process.chdir(drive + cwd.slice(2));
}
adoptFrameworkDriveCase();

const COMMANDS = [
  new PlaywrightCommand(),
  new Command('locators', 'locators.ts', "sync or check the app's locator registry"),
  new Command('discover', 'discover.ts', 'fill registry values from the live page'),
  new Command('codegen', 'codegen.mjs', "Playwright codegen against the app's BASE_URL"),
  new Command('commands', 'commands.ts', 'verify and record per-test run commands'),
  new Command('dashboard', 'dashboard.mjs', "build the app's QA dashboard"),
  new Command('check', 'pr-check.mjs', 'pre-PR check for every app'),
  new Command('new-app', 'new-app.ts', 'scaffold apps/<name> from templates/app'),
];

function usage() {
  const width = Math.max(...COMMANDS.map((c) => c.name.length));
  return ['usage: void <command> [args]', '', ...COMMANDS.map((c) => `  ${c.name.padEnd(width)}  ${c.summary}`)].join('\n');
}

const [name, ...args] = process.argv.slice(2);
const command = COMMANDS.find((c) => c.name === name);
if (!command) {
  process.stderr.write(`${name ? `unknown command "${name}"\n\n` : ''}${usage()}\n`);
  process.exit(name ? 1 : 0);
}
process.exit(command.run(args));
