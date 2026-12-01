/**
 * Architecture rules, enforced as tests so a boundary, once won, can't quietly regress (void's
 * "ratchet": docs/decisions/0003). Each rule is first shown to catch a violation in a synthetic
 * file, then checked against the real repository: the framework, every app under apps/, and the
 * app template. Rules:
 *
 *   framework  core/ imports nothing else of the framework; elements never reach the runtime;
 *              locators never execute; the framework never imports an app       (0003, 0016)
 *   apps       an app never imports another app, and imports the framework only by package
 *              name (@void-ts/web-automation/...), never by relative path               (0016)
 *   layers     API specs never import page objects, element pages or the UI test base, and never
 *              use the `page`, `app` or `context` fixtures; each layer imports only its own test
 *              base (0017)
 *   logging    no console.* anywhere                                               (0012)
 *
 * No browser and no app: run with `npm run test:unit`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { apiTest as test, expect } from '../../fixtures/api';

const REPO = path.resolve(__dirname, '..', '..', '..', '..');
const FRAMEWORK = 'frameworks/web-automation';

/** A TypeScript source file, repo-relative, with what it imports. */
class SourceFile {
  constructor(
    /** Repo-relative, forward slashes: "apps/shop/tests/ui/cart.spec.ts". */
    readonly path: string,
    readonly text: string
  ) {}

  static read(repoRelative: string): SourceFile {
    return new SourceFile(repoRelative, fs.readFileSync(path.join(REPO, repoRelative), 'utf8'));
  }

  private get specifiers(): string[] {
    return [...this.text.matchAll(/(?:from\s+|import\s*\(\s*|require\s*\(\s*)['"]([^'"]+)['"]/g)].map((m) => m[1]);
  }

  /** Relative imports, resolved to repo-relative paths. */
  get imports(): string[] {
    return this.specifiers
      .filter((s) => s.startsWith('.'))
      .map((s) => path.posix.normalize(path.posix.join(path.posix.dirname(this.path), s)));
  }

  /** Package imports, as written: "@void-ts/web-automation/fixtures/ui". */
  get packageImports(): string[] {
    return this.specifiers.filter((s) => !s.startsWith('.'));
  }
}

/** Every .ts file under the given repo-relative folders. */
function sourcesUnder(...folders: string[]): SourceFile[] {
  const out: SourceFile[] = [];
  const walk = (rel: string): void => {
    for (const entry of fs.readdirSync(path.join(REPO, rel), { withFileTypes: true })) {
      const child = `${rel}/${entry.name}`;
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRS.has(entry.name)) walk(child);
      } else if (entry.name.endsWith('.ts')) {
        out.push(SourceFile.read(child));
      }
    }
  };
  folders.filter((f) => fs.existsSync(path.join(REPO, f))).forEach(walk);
  return out;
}
const SKIPPED_DIRS = new Set(['node_modules', 'test-results', 'test-results-archive', 'playwright-report']);

/** The apps under apps/ plus the template, as repo-relative roots. */
function appRoots(): string[] {
  const apps = fs.existsSync(path.join(REPO, 'apps'))
    ? fs.readdirSync(path.join(REPO, 'apps'), { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => `apps/${d.name}`)
    : [];
  return [...apps, 'templates/app'].filter((root) => fs.existsSync(path.join(REPO, root, 'app.config.cjs')));
}

/** A rule over source files: returns one line per violation. */
abstract class Rule {
  constructor(readonly description: string) {}
  abstract violations(files: readonly SourceFile[]): string[];
}

/** Files under `from` must not import (relatively) anything under `forbidden`. */
class ImportRule extends Rule {
  constructor(
    description: string,
    private readonly from: string,
    private readonly forbidden: readonly string[]
  ) {
    super(description);
  }
  violations(files: readonly SourceFile[]): string[] {
    return files
      .filter((f) => f.path.startsWith(`${this.from}/`))
      .flatMap((f) => f.imports.filter((t) => this.forbidden.some((dir) => t === dir || t.startsWith(`${dir}/`))).map((t) => `${f.path} -> ${t}`));
  }
}

/** An app's files must not import another app, nor the framework by relative path. */
class AppIsolationRule extends Rule {
  constructor(private readonly appRoot: string) {
    super(`${appRoot} imports no other app and the framework only by package name`);
  }
  violations(files: readonly SourceFile[]): string[] {
    return files
      .filter((f) => f.path.startsWith(`${this.appRoot}/`))
      .flatMap((f) => f.imports.filter((t) => !t.startsWith(`${this.appRoot}/`)).map((t) => `${f.path} -> ${t}`));
  }
}

/** Files under `from` must not import packages whose name starts with any of `forbidden`. */
class PackageImportRule extends Rule {
  constructor(
    description: string,
    private readonly from: string,
    private readonly forbidden: readonly string[]
  ) {
    super(description);
  }
  violations(files: readonly SourceFile[]): string[] {
    return files
      .filter((f) => f.path.startsWith(`${this.from}/`))
      .flatMap((f) => f.packageImports.filter((p) => this.forbidden.some((x) => p.startsWith(x))).map((p) => `${f.path} -> ${p}`));
  }
}

/** Test callbacks under `from` must not destructure any of `fixtures` (`async ({ page }) => ...`). */
class FixtureUseRule extends Rule {
  constructor(
    description: string,
    private readonly from: string,
    private readonly fixtures: readonly string[]
  ) {
    super(description);
  }
  violations(files: readonly SourceFile[]): string[] {
    const used = new RegExp(`\\b(${this.fixtures.join('|')})\\b`);
    return files
      .filter((f) => f.path.startsWith(`${this.from}/`))
      .flatMap((f) => [...f.text.matchAll(/async\s*\(\s*\{([^}]*)\}/g)].filter((m) => used.test(m[1])).map((m) => `${f.path}: ({${m[1].trim()}})`));
  }
}

/** No line of code (comments excluded) may match `pattern`. */
class ContentRule extends Rule {
  constructor(
    description: string,
    private readonly pattern: RegExp
  ) {
    super(description);
  }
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

/** The layer rules for one app root. */
function layerRules(appRoot: string): Rule[] {
  return [
    new ImportRule(`${appRoot}: API specs never import page objects, element pages or the UI test base`, `${appRoot}/tests/api`, [
      `${appRoot}/pages`,
      `${appRoot}/fixtures/ui`,
    ]),
    new PackageImportRule(`${appRoot}: API specs never import the framework's UI side`, `${appRoot}/tests/api`, [
      '@void-ts/web-automation/fixtures/ui',
      '@void-ts/web-automation/core/runtime',
      '@void-ts/web-automation/core/elements',
      '@void-ts/web-automation/pages',
    ]),
    new FixtureUseRule(`${appRoot}: API specs never use the page or app fixtures`, `${appRoot}/tests/api`, ['page', 'app', 'context']),
    new ImportRule(`${appRoot}: UI specs use the UI test base, not the API one`, `${appRoot}/tests/ui`, [`${appRoot}/fixtures/api`]),
  ];
}

const FRAMEWORK_RULES: Rule[] = [
  new ImportRule('core never imports the rest of the framework', `${FRAMEWORK}/core`, [
    `${FRAMEWORK}/utils`,
    `${FRAMEWORK}/pages`,
    `${FRAMEWORK}/fixtures`,
    `${FRAMEWORK}/tests`,
    `${FRAMEWORK}/scripts`,
    `${FRAMEWORK}/auth`,
    `${FRAMEWORK}/config`,
  ]),
  new ImportRule('elements describe; they never reach the runtime that executes them', `${FRAMEWORK}/core/elements`, [`${FRAMEWORK}/core/runtime`]),
  new ImportRule('locators resolve values; they never execute actions', `${FRAMEWORK}/core/locators`, [
    `${FRAMEWORK}/core/runtime`,
    `${FRAMEWORK}/core/actions`,
  ]),
  new ImportRule('the framework never imports an app or the template', FRAMEWORK, ['apps', 'templates']),
  new PackageImportRule('the framework never imports an app package', FRAMEWORK, ['@apps/']),
];

const LOGGING_RULE = new ContentRule('log through @void.01/advanced-logger, never console.*', /\bconsole\.(log|info|warn|error|debug)\(/);

test.describe('architecture rules catch what they claim to', () => {
  test('an import rule flags a forbidden import and ignores an allowed one', () => {
    const files = [
      new SourceFile(`${FRAMEWORK}/core/runtime/Bad.ts`, "import { x } from '../../utils/helpers/x';"),
      new SourceFile(`${FRAMEWORK}/core/runtime/Good.ts`, "import { y } from '../locators/registry';"),
    ];
    expect(FRAMEWORK_RULES[0].violations(files)).toEqual([`${FRAMEWORK}/core/runtime/Bad.ts -> ${FRAMEWORK}/utils/helpers/x`]);
  });

  test('the framework may not import an app', () => {
    const files = [new SourceFile(`${FRAMEWORK}/utils/Bad.ts`, "import { x } from '../../../apps/shop/helpers/x';")];
    expect(FRAMEWORK_RULES[3].violations(files)).toEqual([`${FRAMEWORK}/utils/Bad.ts -> apps/shop/helpers/x`]);
  });

  test('an app may not import another app or the framework by relative path', () => {
    const rule = new AppIsolationRule('apps/shop');
    const files = [
      new SourceFile('apps/shop/tests/ui/a.spec.ts', "import { x } from '../../../billing/helpers/x';\nimport { y } from '../../helpers/y';"),
      new SourceFile('apps/shop/helpers/b.ts', "import { z } from '../../../frameworks/web-automation/core/actions';\nimport { w } from '@void-ts/web-automation/core/actions';"),
    ];
    expect(rule.violations(files)).toEqual([
      'apps/shop/tests/ui/a.spec.ts -> apps/billing/helpers/x',
      'apps/shop/helpers/b.ts -> frameworks/web-automation/core/actions',
    ]);
  });

  test('an API spec may not reach for the UI', () => {
    const [imports, packages, fixtures] = layerRules('apps/shop');
    const spec = new SourceFile(
      'apps/shop/tests/api/orders.spec.ts',
      "import { OrdersPage } from '../../pages/appPages/OrdersPage';\nimport { uiTest } from '@void-ts/web-automation/fixtures/ui';\ntest('x', async ({ request, page }) => {});"
    );
    expect(imports.violations([spec])).toEqual(['apps/shop/tests/api/orders.spec.ts -> apps/shop/pages/appPages/OrdersPage']);
    expect(packages.violations([spec])).toEqual(['apps/shop/tests/api/orders.spec.ts -> @void-ts/web-automation/fixtures/ui']);
    expect(fixtures.violations([spec])).toEqual(['apps/shop/tests/api/orders.spec.ts: ({request, page})']);
  });

  test('an API spec using only request passes', () => {
    const spec = new SourceFile('apps/shop/tests/api/ok.spec.ts', "import { test } from '../../fixtures/api';\ntest('x', async ({ request }) => {});");
    expect(layerRules('apps/shop').flatMap((rule) => rule.violations([spec]))).toEqual([]);
  });

  test('the logging rule flags console calls in code, not in comments', () => {
    const files = [new SourceFile('apps/shop/X.ts', "console.log('hi');\n// console.log('ok in a comment')\n * console.warn in a doc comment")];
    expect(LOGGING_RULE.violations(files)).toEqual(['apps/shop/X.ts:1']);
  });
});

test.describe('architecture rules hold for the repository', () => {
  const roots = appRoots();
  const sources = sourcesUnder(FRAMEWORK, ...roots);

  test('there is at least one app and the template', () => {
    expect(roots).toContain('templates/app');
    expect(roots.length).toBeGreaterThan(1);
  });

  for (const rule of [...FRAMEWORK_RULES, ...roots.map((root) => new AppIsolationRule(root)), ...roots.flatMap(layerRules)]) {
    test(rule.description, () => {
      expect(rule.violations(sources)).toEqual([]);
    });
  }

  test(LOGGING_RULE.description, () => {
    // This file is excluded: its synthetic examples above contain the very calls the rule bans.
    const checked = sources.filter((f) => !f.path.endsWith('tests/unit/architecture.spec.ts'));
    expect(LOGGING_RULE.violations(checked)).toEqual([]);
  });
});
