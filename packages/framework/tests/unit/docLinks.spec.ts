/**
 * Every relative link in an app's docs (nav map, sub-maps, screen pages, run commands) and in
 * the app template's docs must point at a file that exists. A moved screen or renamed sub-map
 * otherwise leaves links that only a reader discovers. Run with `npm run test:unit`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { apiTest as test, expect } from '../../fixtures/api';

const REPO = path.resolve(__dirname, '..', '..', '..', '..');

/** A Markdown file and its relative link targets (external links and in-page anchors excluded). */
class MarkdownFile {
  constructor(
    readonly file: string,
    readonly text: string
  ) {}

  get relativeLinks(): string[] {
    return [...this.text.matchAll(/\]\(([^)\s]+)\)/g)]
      .map((m) => m[1].split('#')[0])
      .filter((target) => target && !/^[a-z]+:/i.test(target));
  }

  /** "file -> target" for each link whose target does not exist. */
  brokenLinks(): string[] {
    return this.relativeLinks
      .filter((target) => !fs.existsSync(path.resolve(path.dirname(this.file), decodeURIComponent(target))))
      .map((target) => `${path.relative(REPO, this.file).replace(/\\/g, '/')} -> ${target}`);
  }
}

function markdownUnder(dir: string): MarkdownFile[] {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) return markdownUnder(full);
    return entry.name.endsWith('.md') ? [new MarkdownFile(full, fs.readFileSync(full, 'utf8'))] : [];
  });
}

function appDocDirs(): string[] {
  const apps = path.join(REPO, 'apps');
  const roots = fs.existsSync(apps) ? fs.readdirSync(apps).map((name) => path.join(apps, name)) : [];
  return [...roots, path.join(REPO, 'templates', 'app')].map((root) => path.join(root, 'docs')).filter((dir) => fs.existsSync(dir));
}

test.describe('doc links', () => {
  test('a missing target is reported, an existing one and external links are not', () => {
    const file = new MarkdownFile(path.join(REPO, 'README.md'), '[ok](package.json) [gone](no-such-file.md) [web](https://example.com) [anchor](#top)');
    expect(file.brokenLinks()).toEqual(['README.md -> no-such-file.md']);
  });

  for (const dir of appDocDirs()) {
    test(`every relative link resolves in ${path.relative(REPO, dir).replace(/\\/g, '/')}`, () => {
      expect(markdownUnder(dir).flatMap((f) => f.brokenLinks())).toEqual([]);
    });
  }
});
