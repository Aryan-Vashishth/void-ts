/**
 * Architecture rules, enforced as tests so a boundary, once won, can't quietly regress (void's
 * "ratchet": docs/decisions/0003-boundaries-enforced-by-tests.md). Each rule is first shown to
 * catch a violation in a synthetic file, then checked against the real tree.
 * No browser and no app: run with `npm run test:unit`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test, expect } from '../../fixtures/pageFixtures';

const REPO = path.resolve(__dirname, '..', '..');

/** A TypeScript source file and the repo-relative targets of its relative imports. */
class SourceFile {
  constructor(
    /** Repo-relative, forward slashes: "core/runtime/VoidApp.ts". */
    readonly path: string,
    readonly text: string
  ) {}

  static read(repoRelative: string): SourceFile {
    return new SourceFile(repoRelative, fs.readFileSync(path.join(REPO, repoRelative), 'utf8'));
  }

  /** Relative imports (`from './x'`, `import('./x')`, `require('./x')`) resolved against this file. */
  get imports(): string[] {
    const specifiers = [...this.text.matchAll(/(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"](\.{1,2}\/[^'"]+)['"]/g)].map((m) => m[1]);
    return specifiers.map((s) => path.posix.normalize(path.posix.join(path.posix.dirname(this.path), s)));
  }
}

/** Every .ts file under the given repo-relative folders (node_modules and generated output excluded). */
function sourcesUnder(...folders: string[]): SourceFile[] {
  const out: SourceFile[] = [];
  const walk = (rel: string): void => {
    for (const entry of fs.readdirSync(path.join(REPO, rel), { withFileTypes: true })) {
      const child = `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        if (entry.name !== 'node_modules') walk(child);
      } else if (entry.name.endsWith('.ts')) {
        out.push(SourceFile.read(child));
      }
    }
  };
  folders.filter((f) => fs.existsSync(path.join(REPO, f))).forEach(walk);
  return out;
}

/** A dependency rule: files under `from` must not import anything under `forbidden`. */
class ImportRule {
  constructor(
    readonly description: string,
    private readonly from: string,
    private readonly forbidden: readonly string[]
  ) {}

  /** "file -> import" for each violation among `files`. */
  violations(files: readonly SourceFile[]): string[] {
    return files
      .filter((f) => f.path.startsWith(`${this.from}/`))
      .flatMap((f) => f.imports.filter((target) => this.forbidden.some((dir) => target.startsWith(`${dir}/`))).map((t) => `${f.path} -> ${t}`));
  }
}

/** A content rule: no file under `folders` may contain `pattern` (comments included, on purpose). */
class ContentRule {
  constructor(
    readonly description: string,
    private readonly pattern: RegExp
  ) {}

  violations(files: readonly SourceFile[]): string[] {
    return files.flatMap((f) =>
      f.text
        .split(/\r?\n/)
        .map((line, i) => ({ line, i }))
        .filter(({ line }) => this.pattern.test(line) && !line.trim().startsWith('*') && !line.trim().startsWith('//'))
        .map(({ i }) => `${f.path}:${i + 1}`)
    );
  }
}

const IMPORT_RULES = [
  new ImportRule('core is the framework: it never depends on app code, helpers, fixtures or tests', 'core', [
    'utils',
    'pages',
    'fixtures',
    'tests',
    'scripts',
  ]),
  new ImportRule('elements describe; they never reach the runtime that executes them', 'core/elements', ['core/runtime']),
  new ImportRule('locators resolve values; they never execute actions', 'core/locators', ['core/runtime', 'core/actions']),
];

const LOGGING_RULE = new ContentRule('log through @void.01/advanced-logger, never console.*', /\bconsole\.(log|info|warn|error|debug)\(/);

test.describe('architecture rules catch what they claim to', () => {
  test('an import rule flags a forbidden import and ignores an allowed one', () => {
    const files = [
      new SourceFile('core/runtime/Bad.ts', "import { x } from '../../utils/helpers/x';"),
      new SourceFile('core/runtime/Good.ts', "import { y } from '../locators/registry';"),
    ];
    expect(IMPORT_RULES[0].violations(files)).toEqual(['core/runtime/Bad.ts -> utils/helpers/x']);
  });

  test('the elements rule flags an element importing the runtime', () => {
    const files = [new SourceFile('core/elements/Bad.ts', "import type { VoidApp } from '../runtime/VoidApp';")];
    expect(IMPORT_RULES[1].violations(files)).toEqual(['core/elements/Bad.ts -> core/runtime/VoidApp']);
  });

  test('the logging rule flags console calls in code, not in comments', () => {
    const files = [new SourceFile('pages/X.ts', "console.log('hi');\n// console.log('ok in a comment')\n * console.warn in a doc comment")];
    expect(LOGGING_RULE.violations(files)).toEqual(['pages/X.ts:1']);
  });
});

test.describe('architecture rules hold for the codebase', () => {
  const sources = sourcesUnder('core', 'pages', 'utils', 'fixtures', 'tests');

  for (const rule of IMPORT_RULES) {
    test(rule.description, () => {
      expect(rule.violations(sources)).toEqual([]);
    });
  }

  test(LOGGING_RULE.description, () => {
    // This file is excluded: its synthetic examples above contain the very calls the rule bans.
    const checked = sources.filter((f) => f.path !== 'tests/unit/architecture.spec.ts');
    expect(LOGGING_RULE.violations(checked)).toEqual([]);
  });
});
