/**
 * Every package and every top-level folder of the framework has a README.md, so anyone can see
 * what a folder does without reading its code; every relative link in those READMEs resolves.
 * Required:
 *   - the repository root
 *   - frameworks/web-automation, each of its folders (generated output excluded), each folder of core/
 *   - every app under apps/ and the app template
 *   - every app's (and the template's) docs/nav-map/
 * Run with `npm run test:unit`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { apiTest as test, expect } from '../../fixtures/api';

const REPO = path.resolve(__dirname, '..', '..', '..', '..');
const FRAMEWORK = path.join(REPO, 'frameworks', 'web-automation');
/** Folders tools create at runtime: never documented, never committed. */
const GENERATED = new Set(['node_modules', 'logs', 'test-results', 'test-results-archive', 'playwright-report', '.run-in-progress', '.locator-discovery']);

function subfolders(dir: string): string[] {
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && !GENERATED.has(d.name))
    .map((d) => path.join(dir, d.name));
}

function appRoots(): string[] {
  const apps = path.join(REPO, 'apps');
  return [...(fs.existsSync(apps) ? subfolders(apps) : []), path.join(REPO, 'templates', 'app')];
}

function requiredReadmeFolders(): string[] {
  return [
    REPO,
    FRAMEWORK,
    ...subfolders(FRAMEWORK),
    ...subfolders(path.join(FRAMEWORK, 'core')),
    ...appRoots(),
    ...appRoots().map((root) => path.join(root, 'docs', 'nav-map')),
  ];
}

const rel = (p: string): string => path.relative(REPO, p).replace(/\\/g, '/');

test.describe('README badges', () => {
  const readme = fs.readFileSync(path.join(REPO, 'README.md'), 'utf8');

  test('the version badge shows the version in package.json', () => {
    const version = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8')).version as string;
    // shields.io static badge: a "-" in the label or message is written "--".
    expect(readme).toContain(`https://img.shields.io/badge/VOID--ts-v${version.replace(/-/g, '--')}-`);
  });

  test('every CI status badge shows main, for a workflow in this repository that runs on push to main', () => {
    const statusBadges = [...readme.matchAll(/!\[[^\]]*\]\((https:\/\/github\.com\/[^)]+\/actions\/workflows\/([^/]+)\/badge\.svg[^)]*)\)/g)];
    expect(statusBadges.length).toBeGreaterThan(0);
    for (const [, url, workflowFile] of statusBadges) {
      expect(url, 'badge must be pinned to main').toContain('?branch=main');
      const workflow = path.join(REPO, '.github', 'workflows', workflowFile);
      expect(fs.existsSync(workflow), `${workflowFile} must exist`).toBe(true);
      expect(fs.readFileSync(workflow, 'utf8'), `${workflowFile} must run on push to main`).toMatch(/push:\s*\n\s*branches:\s*\[main\]/);
    }
  });

  test('no badge reads a file from the repository (it breaks while the repository is private)', () => {
    const rawReads = [...readme.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => m[1]).filter((url) => url.includes('raw.githubusercontent'));
    expect(rawReads).toEqual([]);
  });
});

test.describe('READMEs', () => {
  test('every package and framework folder has a README.md', () => {
    const missing = requiredReadmeFolders().filter((dir) => !fs.existsSync(path.join(dir, 'README.md')));
    expect(missing.map(rel)).toEqual([]);
  });

  test('every relative link in those READMEs resolves', () => {
    const broken = [...requiredReadmeFolders().map((dir) => path.join(dir, 'README.md')), path.join(REPO, 'AGENTS.md')]
      .filter((file) => fs.existsSync(file))
      .flatMap((file) =>
        [...fs.readFileSync(file, 'utf8').matchAll(/\]\(([^)\s]+)\)/g)]
          .map((m) => m[1].split('#')[0])
          .filter((target) => target && !/^[a-z]+:/i.test(target))
          .filter((target) => !fs.existsSync(path.resolve(path.dirname(file), target)))
          .map((target) => `${rel(file)} -> ${target}`)
      );
    expect(broken).toEqual([]);
  });
});
