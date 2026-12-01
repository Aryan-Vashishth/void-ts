/**
 * Unit tests for `npm run new-app` (utils/scaffold/AppScaffolder.ts), run against the real
 * templates/app/ copied into a temporary apps folder, so a template change that breaks
 * scaffolding fails here. Run with `npm run test:unit`.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { apiTest as test, expect } from '../../fixtures/api';
import { AppScaffolder } from '../../utils/scaffold/AppScaffolder';

const TEMPLATE = path.resolve(__dirname, '..', '..', '..', '..', 'templates', 'app');

function scaffolder(): { scaffolder: AppScaffolder; appsDir: string } {
  const appsDir = fs.mkdtempSync(path.join(os.tmpdir(), 'void-apps-'));
  return { scaffolder: new AppScaffolder(TEMPLATE, appsDir), appsDir };
}

test.describe('AppScaffolder', () => {
  test('copies the template and names the app in package.json and app.config.cjs', () => {
    const { scaffolder: s } = scaffolder();
    const target = s.create('order-portal');

    const pkg = JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf8'));
    expect(pkg.name).toBe('@apps/order-portal');
    expect(pkg.description).toBe('Application under test: order-portal.');
    expect(fs.readFileSync(path.join(target, 'app.config.cjs'), 'utf8')).toContain("name: 'order-portal'");
    for (const file of ['playwright.config.ts', 'tests/auth.setup.ts', 'tests/ui/home.spec.ts', 'tests/api/health.spec.ts', 'docs/nav-map.md', 'env/env.dev.example']) {
      expect(fs.existsSync(path.join(target, file)), file).toBe(true);
    }
  });

  test('never copies env files with values or generated output', () => {
    const { scaffolder: s } = scaffolder();
    const target = s.create('clean-copy');
    const env = fs.readdirSync(path.join(target, 'env'));
    expect(env.filter((f) => f.startsWith('.env.') || f === 'secrets.env')).toEqual([]);
    expect(fs.existsSync(path.join(target, 'test-results'))).toBe(false);
  });

  test('refuses a name that is not kebab-case', () => {
    const { scaffolder: s } = scaffolder();
    expect(() => s.create('OrderPortal')).toThrow(/kebab-case/);
    expect(() => s.create('order_portal')).toThrow(/kebab-case/);
  });

  test('refuses to overwrite an existing app', () => {
    const { scaffolder: s, appsDir } = scaffolder();
    fs.mkdirSync(path.join(appsDir, 'taken'));
    expect(() => s.create('taken')).toThrow(/already exists/);
  });
});
