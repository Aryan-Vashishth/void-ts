/**
 * Unit tests for the nav map's layout (scripts/nav-map.cjs), and checks that every committed map
 * (one per app under apps/, plus the templates/app skeleton) stays navigable: every sub-map is
 * listed in its index, no flow is defined twice, no sub-map outgrows the size an LLM should open
 * in one read. Run with `npm run test:unit`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test, expect } from '@playwright/test';
import { NavMap, NAV_MAP_DIR, NAV_MAP_INDEX, SUB_MAP_LINE_LIMIT } from '../../scripts/nav-map.cjs';
import { AppContext, APP_CONFIG_FILE } from '../../core/app/AppContext.cjs';

const REPO = AppContext.repoRoot(__dirname);
const APPS_DIR = 'apps';
const TEMPLATE_DIR = 'templates/app';

/** Every app folder (repo-relative) and the template: each one's nav map must stay navigable. */
function appDirs(): string[] {
  const apps = fs.existsSync(path.join(REPO, APPS_DIR))
    ? fs.readdirSync(path.join(REPO, APPS_DIR)).map((name) => `${APPS_DIR}/${name}`)
    : [];
  return [...apps, TEMPLATE_DIR].filter((dir) => fs.existsSync(path.join(REPO, dir, APP_CONFIG_FILE)));
}

/** An app's nav map as it is in the working tree. */
function committedNavMap(appDir: string): NavMap {
  const index = NavMap.indexPath(appDir);
  const dir = NavMap.dirPath(appDir);
  const files = new Map<string, string>([[index, fs.readFileSync(path.join(REPO, index), 'utf8')]]);
  for (const name of fs.readdirSync(path.join(REPO, dir))) {
    if (name.endsWith('.md')) files.set(`${dir}/${name}`, fs.readFileSync(path.join(REPO, dir, name), 'utf8'));
  }
  return new NavMap(files, appDir);
}

test.describe('NavMap', () => {
  test('the map is the index and the sub-maps: the folder README and screen pages are not', () => {
    const files = new Map([
      [NAV_MAP_INDEX, '# index'],
      [`${NAV_MAP_DIR}/orders.md`, '#### flow: create-order'],
      [`${NAV_MAP_DIR}/README.md`, '#### flow: not-a-flow'],
      [`${NAV_MAP_DIR}/screens/order-form/page.md`, '#### flow: also-not-a-flow'],
    ]);
    const onlyMap = new NavMap(files);
    expect([...onlyMap.files.keys()]).toEqual([NAV_MAP_INDEX, `${NAV_MAP_DIR}/orders.md`]);
    expect([...onlyMap.flowNames()]).toEqual(['create-order']);
  });

  const map = new NavMap(
    new Map([
      [NAV_MAP_INDEX, '# Nav map\n| [`orders.md`](nav-map/orders.md) | Orders |'],
      [`${NAV_MAP_DIR}/orders.md`, '#### flow: create-order\n**Status:** unverified\n\n#### flow: cancel-order\n'],
      [`${NAV_MAP_DIR}/_auth.md`, '#### flow: login\n#### flow: create-order\n'],
    ])
  );

  test('finds every flow with the file that defines it', () => {
    expect(map.flows()).toEqual([
      { name: 'create-order', file: 'docs/nav-map/orders.md' },
      { name: 'cancel-order', file: 'docs/nav-map/orders.md' },
      { name: 'login', file: 'docs/nav-map/_auth.md' },
      { name: 'create-order', file: 'docs/nav-map/_auth.md' },
    ]);
  });

  test('reports a flow defined in two files', () => {
    expect(map.duplicateFlows()).toEqual([{ name: 'create-order', files: ['docs/nav-map/orders.md', 'docs/nav-map/_auth.md'] }]);
  });

  test('flags a sub-map over the line limit, never the index', () => {
    const long = Array.from({ length: SUB_MAP_LINE_LIMIT + 1 }, (_, i) => `line ${i}`).join('\n');
    const big = new NavMap(new Map([[NAV_MAP_INDEX, long], [`${NAV_MAP_DIR}/orders.md`, long]]));
    expect(big.oversized()).toEqual([{ file: 'docs/nav-map/orders.md', lines: SUB_MAP_LINE_LIMIT + 1 }]);
  });

  test('recognises the index and sub-map paths only', () => {
    expect(NavMap.isNavMapPath('docs/nav-map.md')).toBe(true);
    expect(NavMap.isNavMapPath('docs/nav-map/orders.md')).toBe(true);
    expect(NavMap.isNavMapPath('docs/nav-map/assets/orders/new-order.png')).toBe(true);
    expect(NavMap.isNavMapPath('docs/nav-map-old.md')).toBe(false);
  });

  test('scopes paths to an app folder', () => {
    expect(NavMap.indexPath('apps/shop')).toBe('apps/shop/docs/nav-map.md');
    expect(NavMap.dirPath('apps/shop')).toBe('apps/shop/docs/nav-map');
    expect(NavMap.isNavMapPath('apps/shop/docs/nav-map/orders.md', 'apps/shop')).toBe(true);
    expect(NavMap.isNavMapPath('apps/other/docs/nav-map/orders.md', 'apps/shop')).toBe(false);
    expect(NavMap.isNavMapPath('docs/nav-map/orders.md', 'apps/shop')).toBe(false);
  });

  test('reads every file at a git ref', () => {
    const tree: Record<string, string> = { 'docs/nav-map.md': '# index', 'docs/nav-map/orders.md': '#### flow: create-order' };
    const fakeGit = (args: string[]): string =>
      args[0] === 'ls-tree' ? `${Object.keys(tree).join('\n')}\n` : tree[args[1].slice(args[1].indexOf(':') + 1)];
    expect([...NavMap.atRef(fakeGit, 'main').flowNames()]).toEqual(['create-order']);
  });

  test("reads an app's map at a git ref, its index excluded from the size check", () => {
    const long = Array.from({ length: SUB_MAP_LINE_LIMIT + 1 }, (_, i) => `line ${i}`).join('\n');
    const tree: Record<string, string> = { 'apps/shop/docs/nav-map.md': long, 'apps/shop/docs/nav-map/orders.md': '#### flow: create-order' };
    const fakeGit = (args: string[]): string =>
      args[0] === 'ls-tree' ? `${Object.keys(tree).join('\n')}\n` : tree[args[1].slice(args[1].indexOf(':') + 1)];
    const shop = NavMap.atRef(fakeGit, 'main', 'apps/shop');
    expect([...shop.flowNames()]).toEqual(['create-order']);
    expect(shop.oversized()).toEqual([]);
  });
});

for (const appDir of appDirs()) {
  test.describe(`the committed nav map of ${appDir} is navigable`, () => {
    const map = committedNavMap(appDir);

    test('every sub-map is listed in the index', () => {
      const index = map.files.get(map.index)!;
      const unlisted = [...map.files.keys()].filter((f) => f !== map.index && !index.includes(`(nav-map/${path.basename(f)})`));
      expect(unlisted).toEqual([]);
    });

    test('no flow is defined twice', () => {
      expect(map.duplicateFlows()).toEqual([]);
    });

    test(`no sub-map is over ${SUB_MAP_LINE_LIMIT} lines`, () => {
      expect(map.oversized()).toEqual([]);
    });
  });
}
