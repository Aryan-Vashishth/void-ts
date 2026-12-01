/**
 * `npm run commands -w apps/<app> [-- <spec>... ] [-- --grep <text>]`: verifies and records the
 * command that runs each test of the current app on its own (docs/decisions/0018).
 *
 * For every test found (all of the app's specs, or the ones named), and for every spec file:
 *   1. builds the copy-paste-ready command, run from the repository root, with the layer's npm
 *      script (`test:fast` for ui/api, `manuals` for manuals: TestLayer.npmScript);
 *   2. runs exactly that command;
 *   3. records it in <app>/docs/run-commands.json and .md only if it passed; a failing command
 *      removes the test's old record, so the registry never lists a command that doesn't work.
 *
 * Verification runs set VOID_RUN_RECORD=off so they don't add a run record per command; that
 * variable changes nothing about how a test runs.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { spawnSync } from 'node:child_process';
import { error, info, warn } from '@void.01/advanced-logger';
import { AppContext } from '../core/app/AppContext.cjs';
import { Environment } from '../core/app/environment.cjs';
import { TestLayer } from '../config/TestLayer';
import { RunCommandRegistry, type CommandRecord } from '../utils/commands/RunCommandRegistry';

/** A test as Playwright lists it, located for the command line. */
class ListedTest {
  constructor(
    /** App-relative: "tests/ui/shop.spec.ts". */
    readonly file: string,
    readonly line: number,
    readonly titlePath: string[],
    readonly project: string
  ) {}
}

/** Lists the app's tests through Playwright's JSON list (a dry run: nothing executes). */
class TestCatalog {
  constructor(private readonly app: InstanceType<typeof AppContext>) {}

  list(filters: readonly string[]): ListedTest[] {
    const result = spawnSync('void', ['test', '--list', '--reporter=json', ...filters], {
      cwd: this.app.root,
      encoding: 'utf8',
      shell: process.platform === 'win32',
      env: { ...process.env, QA_MANUALS: '1' },
      maxBuffer: 64 * 1024 * 1024,
    });
    const json = result.stdout.slice(result.stdout.indexOf('{\n'));
    const report = JSON.parse(json) as { suites: Suite[]; errors: Array<{ message: string }> };
    if (report.errors.length) throw new Error(`playwright --list failed: ${report.errors[0].message.split('\n')[0]}`);
    return report.suites.flatMap((s) => this.collect(s, []));
  }

  private collect(suite: Suite, parentTitles: string[]): ListedTest[] {
    // The top-level suite of a file is titled with the file path, not a describe(): leave it out.
    const isFileSuite = suite.title.replace(/\\/g, '/') === suite.file;
    const titles = isFileSuite ? parentTitles : [...parentTitles, suite.title];
    return [
      ...(suite.specs ?? []).flatMap((spec) =>
        spec.tests
          .filter((t) => TestLayer.ofProject(t.projectName))
          .map((t) => new ListedTest(`tests/${spec.file}`, spec.line, [...titles, spec.title], t.projectName))
      ),
      ...(suite.suites ?? []).flatMap((child) => this.collect(child, titles)),
    ];
  }
}

interface Suite {
  title: string;
  file: string;
  specs?: Array<{ title: string; file: string; line: number; tests: Array<{ projectName: string }> }>;
  suites?: Suite[];
}

/** Builds a command and runs it exactly as recorded, from the repository root. */
class CommandVerifier {
  constructor(
    private readonly repoRoot: string,
    private readonly appDir: string
  ) {}

  testCommand(test: ListedTest): string {
    const script = TestLayer.ofProject(test.project)!.npmScript;
    return `npm run ${script} -w ${this.appDir} -- ${test.file}:${test.line} --project=${test.project} --retries=0`;
  }

  specCommand(file: string, project: string): string {
    const script = TestLayer.ofProject(project)!.npmScript;
    return `npm run ${script} -w ${this.appDir} -- ${file} --retries=0`;
  }

  /** Runs the command; resolves to its duration in seconds when it passed, else undefined. */
  verify(command: string): number | undefined {
    info.log(`[commands] verifying: ${command}`);
    const started = Date.now();
    const result = spawnSync(command, { cwd: this.repoRoot, shell: true, stdio: 'ignore', env: { ...process.env, VOID_RUN_RECORD: 'off' } });
    const seconds = Math.round((Date.now() - started) / 100) / 10;
    if (result.status === 0) return seconds;
    warn.failed(`[commands] failed, not recorded: ${command}`);
    return undefined;
  }
}

function main(): void {
  const app = AppContext.current();
  const environment = Environment.current();
  const repoRoot = AppContext.repoRoot(app.root);
  const appDir = app.display(app.root);
  const filters = process.argv.slice(2);

  const tests = new TestCatalog(app).list(filters);
  if (!tests.length) {
    warn.skip(`[commands] no tests found for ${app.name}${filters.length ? ` matching ${filters.join(' ')}` : ''}`);
    return;
  }

  const jsonFile = path.join(app.docsDir, 'run-commands.json');
  const registry = fs.existsSync(jsonFile) ? RunCommandRegistry.fromJson(app.name, fs.readFileSync(jsonFile, 'utf8')) : new RunCommandRegistry(app.name);
  const verifier = new CommandVerifier(repoRoot, appDir);
  const today = new Date().toISOString().slice(0, 10);
  const stamp = { verified: today, environment: environment.testEnv };

  for (const file of [...new Set(tests.map((t) => t.file))]) {
    const project = tests.find((t) => t.file === file)!.project;
    const entry = { scope: 'spec' as const, file, titlePath: [], project: '' };
    const command = verifier.specCommand(file, project);
    const seconds = verifier.verify(command);
    if (seconds === undefined) registry.forget(entry);
    else registry.record({ ...entry, command, seconds, ...stamp });
  }
  for (const test of tests) {
    const entry: Pick<CommandRecord, 'scope' | 'file' | 'titlePath' | 'project'> = { scope: 'test', file: test.file, titlePath: test.titlePath, project: test.project };
    const command = verifier.testCommand(test);
    const seconds = verifier.verify(command);
    if (seconds === undefined) registry.forget(entry);
    else registry.record({ ...entry, command, seconds, ...stamp });
  }

  fs.mkdirSync(app.docsDir, { recursive: true });
  fs.writeFileSync(jsonFile, registry.toJson());
  const mdFile = path.join(app.docsDir, 'run-commands.md');
  fs.writeFileSync(mdFile, registry.render());
  info.success(`[commands] ${app.name}`, { recorded: registry.all.length, file: app.display(mdFile) });
}

try {
  main();
} catch (e) {
  error.failed('npm run commands', { message: (e as Error).message });
  process.exit(1);
}
