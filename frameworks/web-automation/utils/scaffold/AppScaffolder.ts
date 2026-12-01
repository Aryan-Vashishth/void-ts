import * as fs from 'node:fs';
import * as path from 'node:path';

/**
 * Creates apps/<name>/ from templates/app/: the skeleton of one application under test (config,
 * env templates, page objects, layer fixtures, auth setup, example specs, nav map). The template
 * is copied as is, then given the app's name in exactly two places: package.json
 * (`@apps/<name>`) and app.config.cjs (`name`). Nothing else is renamed or generated.
 */
export class AppScaffolder {
  /** kebab-case: it becomes the folder, the package name and the app's name in logs and records. */
  static readonly NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;
  /** The template's own name, replaced by the new app's. */
  static readonly TEMPLATE_NAME = 'app-template';
  /** Generated or secret content never copied from the template. */
  private static readonly SKIPPED = new Set(['node_modules', 'test-results', 'test-results-archive', 'playwright-report', 'logs', '.run-in-progress', '.locator-discovery']);

  constructor(
    private readonly templateDir: string,
    private readonly appsDir: string
  ) {}

  /** The folder the app gets. */
  target(name: string): string {
    return path.join(this.appsDir, name);
  }

  /** Copies the template to apps/<name>/ and names the copy. Returns the new folder. */
  create(name: string): string {
    if (!AppScaffolder.NAME.test(name)) throw new Error(`app name "${name}" must be kebab-case (lowercase letters, digits, hyphens).`);
    const target = this.target(name);
    if (fs.existsSync(target)) throw new Error(`${target} already exists: pick another name or delete it first.`);
    if (!fs.existsSync(path.join(this.templateDir, 'app.config.cjs'))) throw new Error(`${this.templateDir} is not an app template (no app.config.cjs).`);

    this.copy(this.templateDir, target);
    this.rename(path.join(target, 'package.json'), `"@apps/${AppScaffolder.TEMPLATE_NAME}"`, `"@apps/${name}"`);
    this.rename(path.join(target, 'app.config.cjs'), `name: '${AppScaffolder.TEMPLATE_NAME}'`, `name: '${name}'`);
    this.describe(path.join(target, 'package.json'), name);
    return target;
  }

  private copy(from: string, to: string): void {
    fs.mkdirSync(to, { recursive: true });
    for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
      if (AppScaffolder.SKIPPED.has(entry.name) || entry.name.startsWith('.env.') || entry.name === 'secrets.env') continue;
      const source = path.join(from, entry.name);
      const dest = path.join(to, entry.name);
      if (entry.isDirectory()) this.copy(source, dest);
      else fs.copyFileSync(source, dest);
    }
  }

  /** Replaces exactly one occurrence; anything else means the template changed and this must too. */
  private rename(file: string, from: string, to: string): void {
    const text = fs.readFileSync(file, 'utf8');
    const count = text.split(from).length - 1;
    if (count !== 1) throw new Error(`${file}: expected ${from} exactly once, found ${count}; update AppScaffolder with the template.`);
    fs.writeFileSync(file, text.replace(from, to));
  }

  private describe(packageFile: string, name: string): void {
    const pkg = JSON.parse(fs.readFileSync(packageFile, 'utf8')) as Record<string, unknown>;
    pkg.description = `Application under test: ${name}.`;
    fs.writeFileSync(packageFile, `${JSON.stringify(pkg, null, 2)}\n`);
  }
}
