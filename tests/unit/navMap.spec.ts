/**
 * Unit tests for the nav map's layout (scripts/nav-map.cjs), and checks that the committed map
 * stays navigable: every sub-map is listed in the index, no flow is defined twice, no sub-map
 * outgrows the size an LLM should open in one read. Run with `npm run test:unit`.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { test, expect } from '../../fixtures/pageFixtures';
import { NavMap, NAV_MAP_DIR, NAV_MAP_INDEX, SUB_MAP_LINE_LIMIT } from '../../scripts/nav-map.cjs';

const REPO = path.resolve(__dirname, '..', '..');

/** The nav map as it is in the working tree. */
function committedNavMap(): NavMap {
  const files = new Map<string, string>([[NAV_MAP_INDEX, fs.readFileSync(path.join(REPO, NAV_MAP_INDEX), 'utf8')]]);
  for (const name of fs.readdirSync(path.join(REPO, NAV_MAP_DIR))) {
    if (name.endsWith('.md')) files.set(`${NAV_MAP_DIR}/${name}`, fs.readFileSync(path.join(REPO, NAV_MAP_DIR, name), 'utf8'));
  }
  return new NavMap(files);
}

test.describe('NavMap', () => {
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

  test('reads every file at a git ref', () => {
    const tree: Record<string, string> = { 'docs/nav-map.md': '# index', 'docs/nav-map/orders.md': '#### flow: create-order' };
    const fakeGit = (args: string[]): string =>
      args[0] === 'ls-tree' ? `${Object.keys(tree).join('\n')}\n` : tree[args[1].slice(args[1].indexOf(':') + 1)];
    expect([...NavMap.atRef(fakeGit, 'main').flowNames()]).toEqual(['create-order']);
  });
});

test.describe('the committed nav map is navigable', () => {
  const map = committedNavMap();

  test('every sub-map is listed in the index', () => {
    const index = map.files.get(NAV_MAP_INDEX)!;
    const unlisted = [...map.files.keys()].filter((f) => f !== NAV_MAP_INDEX && !index.includes(`(nav-map/${path.basename(f)})`));
    expect(unlisted).toEqual([]);
  });

  test('no flow is defined twice', () => {
    expect(map.duplicateFlows()).toEqual([]);
  });

  test(`no sub-map is over ${SUB_MAP_LINE_LIMIT} lines`, () => {
    expect(map.oversized()).toEqual([]);
  });
});
