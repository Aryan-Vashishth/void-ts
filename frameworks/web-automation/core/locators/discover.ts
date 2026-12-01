import * as fs from 'node:fs';
import * as path from 'node:path';
import { test, type Locator, type Page } from '@playwright/test';
import { info, warn } from '@void.01/advanced-logger';
import { pageMeta, type PageMeta } from '../elements/definePage';
import type { UIElement } from '../elements/UIElement';
import { parseAriaSnapshot, walkAria, type AriaNode } from './ariaTree';
import { readAriaSnapshot } from './maskSecrets';
import { AppContext } from '../app/AppContext.cjs';
import { elementsDir } from './pages';
import { locatorFiles } from './registry';
import { parseLocator, toLocator } from './strategy';
import { readProperties, rel, renderRegistry, syncPage, writeRegistry, type RegistryEntry } from './sync';

/**
 * Locator discovery: turns a live page region's accessibility tree into registry values,
 * verified against the page, so neither a person nor the LLM writes locators by hand.
 *
 *   fill      An existing page definition has empty registry keys. Each element is matched to a
 *             snapshot node by role compatibility (its capability) and name, and the key is filled
 *             ONLY if the candidate locator matches exactly one element on the page. Values
 *             already set are never touched.
 *   scaffold  No page definition yet. Every named, interactive or readable node in the region
 *             becomes an element (capability from its role, name from its accessible name,
 *             grouped by its nearest form/dialog/navigation/landmark), written as a new
 *             pages/elements/<dir>/<Page>.ts plus a filled registry. A person or the LLM then
 *             renames, regroups and deletes what the test doesn't need.
 *
 * Locator preference, each verified by counting matches on the live page:
 *   1. role=<role> name="<name>"                                  unique on the page
 *   2. role=<container> name="<c>" >> role=<role> name="<name>"   scoped by its nearest named container
 *   3. role=<role>                                                a nameless role that is unique (an alert)
 * Anything else (no accessible name, still ambiguous) is reported, not guessed: it needs a
 * test id from the app team (see the nav map's testid notes) or a human-written template.
 *
 * Use it from a spec at the exact screen state (like saveAriaSnapshot), or from
 * `npm run locators:discover` for pages a URL reaches. Remove the call once the page is done.
 */

export interface DiscoverOptions {
  /** Region to snapshot: a Locator, or a registry-syntax locator string. Default: the whole page. */
  region?: Locator | string;
  /** Fill empty registry keys of this existing page (the object definePage returned). */
  fill?: object;
  /** Or create a new page definition: its name and folder under pages/elements/. */
  scaffold?: { name: string; dir: string; force?: boolean };
}

export type DiscoveryStatus = 'filled' | 'already set' | 'ambiguous' | 'no match' | 'skipped' | 'created';

export interface DiscoveryRow {
  key: string;
  status: DiscoveryStatus;
  locator?: string;
  note?: string;
}

export interface DiscoveryResult {
  page: string;
  rows: DiscoveryRow[];
  reportPath: string;
  written: string[];
}

interface Candidate {
  node: AriaNode;
  role: string;
  /** Accessible name, or the inline text for nameless nodes. */
  label: string;
  containers: AriaNode[];
  /** Verified locator value, or undefined when none is unique. */
  locator?: string;
  /** How many elements the plain role+name locator matched. */
  count: number;
  /** For combobox: whether it is a native <select>. */
  nativeSelect?: boolean;
}

// ── Role vocabulary ───────────────────────────────────────────────────────────────────────

const CLICK_ROLES = ['button', 'link', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'tab', 'treeitem'];
const TYPE_ROLES = ['textbox', 'searchbox', 'spinbutton'];
const CHECK_ROLES = ['checkbox', 'switch', 'radio'];
const READ_ROLES = ['heading', 'alert', 'status', 'caption', 'cell', 'columnheader', 'rowheader', 'img'];
const ELEMENT_ROLES = new Set([...CLICK_ROLES, ...TYPE_ROLES, ...CHECK_ROLES, ...READ_ROLES, 'combobox', 'listbox', 'slider']);

/** Containers that scope a locator and name a group. */
const CONTAINER_ROLES: Record<string, string> = {
  form: 'Form',
  dialog: 'Dialog',
  alertdialog: 'Dialog',
  navigation: 'Nav',
  region: 'Section',
  banner: 'Header',
  contentinfo: 'Footer',
  main: 'Main',
  complementary: 'Sidebar',
  search: 'Search',
  menu: 'Menu',
  menubar: 'Menu',
  tablist: 'Tabs',
  toolbar: 'Toolbar',
  group: 'Group',
};

/** Which aria roles can stand behind each capability's role key. */
function compatibleRoles(capability: string, roleKey: string): string[] {
  switch (capability) {
    case 'Clickable':
      return CLICK_ROLES;
    case 'Typeable':
      return [...TYPE_ROLES, 'combobox'];
    case 'ReadOnly':
      return READ_ROLES;
    case 'Checkable':
      return CHECK_ROLES;
    case 'Selectable':
      return ['combobox', 'listbox'];
    case 'Dropdown':
      return roleKey === 'TRIGGER' ? [...CLICK_ROLES, 'combobox'] : [];
    default:
      return []; // Listable: lists aren't matched by name; reported for a human value.
  }
}

// ── Entry point ───────────────────────────────────────────────────────────────────────────

export async function discoverLocators(page: Page, options: DiscoverOptions): Promise<DiscoveryResult> {
  if (!!options.fill === !!options.scaffold) throw new Error('discoverLocators: pass exactly one of `fill` or `scaffold`.');
  const region =
    options.region === undefined
      ? page.locator('body')
      : typeof options.region === 'string'
        ? toLocator(page, parseLocator(options.region))
        : options.region;

  // Match against the raw snapshot (masking could rewrite a name that happens to equal a
  // secret), but write only the masked one: the report lands in test output and archives.
  const { raw: snapshot, masked } = await readAriaSnapshot(region);
  const candidates = await buildCandidates(page, parseAriaSnapshot(snapshot));
  info.result('Locator discovery: snapshot', {
    nodes: [...walkAria(parseAriaSnapshot(snapshot))].length,
    candidates: candidates.length,
    unique: candidates.filter((c) => c.locator).length,
  });

  const result = options.fill ? await fillPage(page, options.fill, candidates) : scaffoldPage(options.scaffold!, candidates);
  result.reportPath = writeReport(result, masked);
  info.table(result.rows.map((r) => ({ key: r.key, status: r.status, locator: r.locator ?? '', note: r.note ?? '' })), `Locator discovery: ${result.page}`);
  info.success(`Locator discovery: ${result.page}`, {
    filledOrCreated: result.rows.filter((r) => r.status === 'filled' || r.status === 'created').length,
    needsAttention: result.rows.filter((r) => r.status === 'ambiguous' || r.status === 'no match').length,
    report: rel(result.reportPath),
  });
  return result;
}

// ── Candidates ────────────────────────────────────────────────────────────────────────────

async function buildCandidates(page: Page, roots: AriaNode[]): Promise<Candidate[]> {
  const out: Candidate[] = [];
  for (const node of walkAria(roots)) {
    if (!ELEMENT_ROLES.has(node.role)) continue;
    const label = (node.name ?? node.text ?? ownText(node)).trim();
    const containers = ancestors(node).filter((a) => a.role in CONTAINER_ROLES);
    const c: Candidate = { node, role: node.role, label, containers, count: 0 };
    await verify(page, c);
    if ((c.role === 'combobox' || c.role === 'listbox') && c.locator) {
      c.nativeSelect = await toLocator(page, parseLocator(c.locator))
        .evaluate((el) => el.tagName === 'SELECT')
        .catch(() => false);
    }
    out.push(c);
  }
  return out;
}

async function verify(page: Page, c: Candidate): Promise<void> {
  const name = c.node.name?.trim();
  if (name && !name.includes(' >> ')) {
    const plain = `role=${c.role} name=${quote(name)}`;
    c.count = await count(page, plain);
    if (c.count === 1) {
      c.locator = plain;
      return;
    }
    // Innermost named container first.
    for (const container of [...c.containers].reverse()) {
      if (!container.name) continue;
      const scoped = `role=${container.role} name=${quote(container.name)} >> ${plain}`;
      if ((await count(page, scoped)) === 1) {
        c.locator = scoped;
        return;
      }
    }
    return;
  }
  // Nameless: usable only if the role alone is unique on the page (a single alert or status).
  const bare = `role=${c.role}`;
  c.count = await count(page, bare);
  if (c.count === 1 && READ_ROLES.includes(c.role)) c.locator = bare;
}

async function count(page: Page, value: string): Promise<number> {
  try {
    return await toLocator(page, parseLocator(value)).count();
  } catch {
    return 0;
  }
}

/** Text a nameless node shows through its `text` children (an alert's message). */
function ownText(node: AriaNode): string {
  return node.children
    .filter((c) => c.role === 'text' && c.text)
    .map((c) => c.text)
    .join(' ');
}

function quote(name: string): string {
  return `"${name}"`;
}

function ancestors(node: AriaNode): AriaNode[] {
  const out: AriaNode[] = [];
  for (let p = node.parent; p; p = p.parent) out.unshift(p);
  return out;
}

// ── fill ──────────────────────────────────────────────────────────────────────────────────

const NAME_NOISE = new Set(['button', 'btn', 'field', 'input', 'link', 'label', 'text', 'heading', 'checkbox', 'radio', 'switch', 'select', 'dropdown', 'tab', 'menu', 'item', 'trigger']);

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

/** Words that name an element by what it is rather than what it says (ERROR_BANNER is an alert). */
const ROLE_WORDS: Record<string, string[]> = {
  alert: ['alert', 'error', 'banner', 'message', 'warning', 'toast'],
  status: ['status', 'message', 'toast', 'notice', 'info'],
  heading: ['heading', 'title', 'header'],
  img: ['image', 'img', 'logo', 'icon'],
  combobox: ['sort', 'select', 'dropdown', 'filter'],
  searchbox: ['search'],
};

/**
 * Share of the element's meaningful name words found in the candidate: its accessible name or
 * text, plus words for its role (prefix match for 4+ letters). An element named only by noise
 * words (MENU, LINK) keeps them, so it still has something to match.
 */
function score(element: UIElement<any>, c: Candidate): number {
  const all = tokens(element.name);
  const meaningful = all.filter((t) => !NAME_NOISE.has(t));
  const want = meaningful.length ? meaningful : all;
  const have = [...tokens(c.label), ...(ROLE_WORDS[c.role] ?? [])];
  if (!want.length || !have.length) return 0;
  // Prefix matches need 4+ letters on BOTH sides: 'title' must not match the 't' of 'T-Shirt'.
  const hit = want.filter((w) => have.some((h) => h === w || (w.length >= 4 && h.length >= 4 && (h.startsWith(w) || w.startsWith(h)))));
  return hit.length / want.length;
}

async function fillPage(page: Page, pageObject: object, candidates: Candidate[]): Promise<DiscoveryResult> {
  const meta = pageMeta(pageObject);
  if (!meta) throw new Error('discoverLocators: `fill` must be a page made by definePage().');
  const existing = readProperties(meta.name);
  const rows: DiscoveryRow[] = [];
  const fill = new Map<string, string>();

  for (const el of meta.elements) {
    for (const role of el.roles) {
      const key = `${el.path}.${role}`;
      if (existing.get(key)) {
        rows.push({ key, status: 'already set', locator: existing.get(key) });
        continue;
      }
      // Parameter types are erased at runtime, so a parameterized element can't be told apart here.
      // It rarely matches anyway (its instances repeat, so no candidate is unique), and if a plain
      // value is ever written for one, .with() fails loudly at run time naming the key.
      const roles = compatibleRoles(el.capability, role);
      if (!roles.length) {
        rows.push({ key, status: 'skipped', note: `${el.capability}.${role} is not matched by name: fill by hand` });
        continue;
      }
      const ranked = candidates
        .filter((c) => roles.includes(c.role) && (el.capability !== 'Selectable' || c.nativeSelect !== false))
        .map((c) => ({ c, s: score(el, c) }))
        .filter((x) => x.s >= 0.5)
        .sort((a, b) => b.s - a.s);
      if (!ranked.length) {
        rows.push({ key, status: 'no match', note: `no ${roles.slice(0, 4).join('/')} whose name matches ${el.name}` });
        continue;
      }
      const top = ranked.filter((x) => x.s === ranked[0].s);
      const unique = top.filter((x) => x.c.locator);
      if (unique.length === 1 && top.length === 1) {
        fill.set(key, unique[0].c.locator!);
        rows.push({ key, status: 'filled', locator: unique[0].c.locator, note: `${unique[0].c.role} "${unique[0].c.label}"` });
      } else {
        const names = top.map((x) => `${x.c.role} "${x.c.label}" (${x.c.locator ? 'unique' : `${x.c.count} matches`})`).join('; ');
        rows.push({ key, status: 'ambiguous', note: names });
      }
    }
  }

  const written: string[] = [];
  if (fill.size) {
    syncPage(meta, 'sync', false, fill);
    written.push(rel(locatorFiles(meta.name).properties), rel(locatorFiles(meta.name).json));
  }
  return { page: meta.name, rows, reportPath: '', written };
}

// ── scaffold ──────────────────────────────────────────────────────────────────────────────

interface ScaffoldElement {
  group: string;
  name: string;
  factory: string;
  roleKey: string;
  locator: string;
  from: string;
}

function scaffoldPage(spec: NonNullable<DiscoverOptions['scaffold']>, candidates: Candidate[]): DiscoveryResult {
  if (!/^[A-Z][A-Za-z0-9]*$/.test(spec.name)) throw new Error(`scaffold: page name "${spec.name}" must be PascalCase.`);
  const tsFile = path.join(elementsDir(), spec.dir, `${spec.name}.ts`);
  const files = locatorFiles(spec.name);
  if (!spec.force && (fs.existsSync(tsFile) || fs.existsSync(files.properties))) {
    throw new Error(`scaffold: ${rel(tsFile)} or its registry already exists. Use fill for an existing page, or force: true to overwrite.`);
  }

  const rows: DiscoveryRow[] = [];
  const elements: ScaffoldElement[] = [];
  const used = new Set<string>();
  const seenRepeats = new Set<string>();

  for (const c of candidates) {
    const group = groupName(c.containers);
    const where = `${c.role} "${c.label || '(no name)'}"`;
    if (!c.label && !c.locator) {
      rows.push({ key: where, status: 'skipped', note: 'no accessible name: ask for a data-testid' });
      continue;
    }
    if (!c.locator) {
      // Same role and name several times (a column of "Add to cart" buttons): one list element.
      const repeatKey = `${group}|${c.role}|${c.label}`;
      if (seenRepeats.has(repeatKey)) continue;
      seenRepeats.add(repeatKey);
      if (c.count > 1 && c.label && !SCAFFOLD_SKIP.has(c.role)) {
        const name = uniqueName(`${constName(c.label)}_${ROLE_SUFFIX[c.role] ?? 'ITEM'}S`, group, used);
        const locator = `role=${c.role} name=${quote(c.label)}`;
        elements.push({ group, name, factory: 'listable', roleKey: 'LIST', locator, from: where });
        rows.push({ key: `${group}.${name}.LIST`, status: 'created', locator, note: `${c.count} identical ${c.role}s: a list. To act on one, make it parameterized with a scoped template.` });
      } else {
        rows.push({ key: where, status: 'ambiguous', note: `${c.count} matches, no unique scope` });
      }
      continue;
    }
    const kind = capabilityFor(c);
    if (!kind || SCAFFOLD_SKIP.has(c.role)) continue;
    const base = constName(c.label || c.role);
    const name = uniqueName(`${base}_${ROLE_SUFFIX[c.role] ?? kind.suffix}`.replace(/^_/, ''), group, used);
    elements.push({ group, name, factory: kind.factory, roleKey: kind.roleKey, locator: c.locator, from: where });
    rows.push({ key: `${group ? `${group}.` : ''}${name}.${kind.roleKey}`, status: 'created', locator: c.locator, note: where });
  }

  const written: string[] = [];
  if (elements.length) {
    fs.mkdirSync(path.dirname(tsFile), { recursive: true });
    fs.writeFileSync(tsFile, renderPageSource(spec.name, tsFile, elements));
    const entries: RegistryEntry[] = elements.map((e) => ({
      section: e.group || spec.name,
      key: `${e.group ? `${e.group}.` : ''}${e.name}.${e.roleKey}`,
      value: e.locator,
    }));
    writeRegistry(spec.name, renderRegistry(spec.name, entries));
    written.push(rel(tsFile), rel(files.properties), rel(files.json));
  } else {
    warn.skip('Locator discovery: nothing in the region could become an element; no files written');
  }
  return { page: spec.name, rows, reportPath: '', written };
}

/** Roles that are fill candidates (a LOGO element) but too noisy to scaffold: every product photo is an img. */
const SCAFFOLD_SKIP = new Set(['img']);

/** Filler words dropped from generated names. */
const NAME_FILLER = new Set(['a', 'an', 'the', 'for', 'of', 'to', 'and', 'or', 'in', 'on', 'with', 'is', 'are', 'your']);

const ROLE_SUFFIX: Record<string, string> = {
  button: 'BUTTON',
  link: 'LINK',
  menuitem: 'MENU_ITEM',
  menuitemcheckbox: 'MENU_ITEM',
  menuitemradio: 'MENU_ITEM',
  tab: 'TAB',
  treeitem: 'ITEM',
  textbox: 'FIELD',
  searchbox: 'FIELD',
  spinbutton: 'FIELD',
  checkbox: 'CHECKBOX',
  switch: 'SWITCH',
  radio: 'RADIO',
  heading: 'HEADING',
  alert: 'ALERT',
  status: 'STATUS',
  img: 'IMAGE',
  cell: 'CELL',
  caption: 'CAPTION',
  slider: 'SLIDER',
};

function capabilityFor(c: Candidate): { factory: string; roleKey: string; suffix: string } | undefined {
  if (CLICK_ROLES.includes(c.role)) return { factory: 'clickable', roleKey: 'TRIGGER', suffix: 'BUTTON' };
  if (TYPE_ROLES.includes(c.role)) return { factory: 'typeable', roleKey: 'INPUT', suffix: 'FIELD' };
  if (CHECK_ROLES.includes(c.role)) return { factory: 'checkable', roleKey: 'INPUT', suffix: 'CHECKBOX' };
  if (READ_ROLES.includes(c.role)) return { factory: 'readOnly', roleKey: 'TEXT', suffix: 'TEXT' };
  if (c.role === 'combobox' || c.role === 'listbox') {
    return c.nativeSelect ? { factory: 'selectable', roleKey: 'INPUT', suffix: 'SELECT' } : { factory: 'typeable', roleKey: 'INPUT', suffix: 'FIELD' };
  }
  return undefined;
}

/** Group from the innermost container: its name in PascalCase plus a role suffix ("Login" form -> LoginForm). */
function groupName(containers: AriaNode[]): string {
  const inner = containers[containers.length - 1];
  if (!inner) return '';
  const suffix = CONTAINER_ROLES[inner.role];
  const base = inner.name ? pascal(inner.name) : '';
  if (!base) return suffix;
  return base.endsWith(suffix) ? base : `${base}${suffix}`;
}

function pascal(s: string): string {
  return tokens(s)
    .slice(0, 4)
    .map((t) => t[0].toUpperCase() + t.slice(1))
    .join('')
    .replace(/^(\d)/, 'N$1');
}

function constName(label: string): string {
  const words = tokens(label).filter((w) => !NAME_FILLER.has(w)).slice(0, 5);
  const name = words.join('_').toUpperCase();
  return /^[A-Z]/.test(name) ? name : `ITEM_${name}`.replace(/_$/, '');
}

function uniqueName(name: string, group: string, used: Set<string>): string {
  let candidate = name.replace(/_+/g, '_').replace(/_$/, '');
  for (let i = 2; used.has(`${group}.${candidate}`); i++) candidate = `${name}_${i}`;
  used.add(`${group}.${candidate}`);
  return candidate;
}

function renderPageSource(page: string, file: string, elements: ScaffoldElement[]): string {
  // Apps import the framework by package name, so a scaffolded page reads the same wherever it lives.
  const core = '@void-ts/web-automation/core/elements';
  const factories = [...new Set(elements.map((e) => e.factory))].sort();
  const groups = new Map<string, ScaffoldElement[]>();
  for (const e of elements) {
    if (!groups.has(e.group)) groups.set(e.group, []);
    groups.get(e.group)!.push(e);
  }
  const lines = [
    `import { ${factories.join(', ')} } from '${core}/capabilities';`,
    `import { definePage } from '${core}/definePage';`,
    '',
    '/**',
    ` * ${page}: scaffolded by locator discovery from the page's accessibility tree.`,
    ' * Review before use: rename elements to what they mean to the test, delete what no test needs,',
    ' * regroup, then `npm run locators -- --prune` to drop the registry keys of anything deleted.',
    ` * Locators: pages/locators/${page}/locators.properties`,
    ' */',
    `export const ${page} = definePage('${page}', {`,
  ];
  for (const [group, list] of groups) {
    const indent = group ? '    ' : '  ';
    if (group) lines.push(`  ${group}: {`);
    for (const e of list) lines.push(`${indent}${e.name}: ${e.factory}(), // ${e.from.replace(/\s+/g, ' ').slice(0, 80)}`);
    if (group) lines.push('  },');
  }
  lines.push('});', '');
  return lines.join('\n');
}

// ── report ────────────────────────────────────────────────────────────────────────────────

function writeReport(result: DiscoveryResult, snapshot: string): string {
  let dir: string;
  try {
    dir = test.info().outputDir;
  } catch {
    dir = AppContext.current().discoveryDir;
  }
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `locator-discovery-${result.page}.md`);
  const esc = (s = '') => s.replace(/\|/g, '\\|');
  const body = [
    `# Locator discovery: ${result.page}`,
    '',
    `Written: ${result.written.length ? result.written.join(', ') : 'nothing'}`,
    '',
    '| key | status | locator | note |',
    '|---|---|---|---|',
    ...result.rows.map((r) => `| ${esc(r.key)} | ${r.status} | \`${esc(r.locator)}\` | ${esc(r.note)} |`),
    '',
    '## Snapshot',
    '',
    '```yaml',
    snapshot,
    '```',
    '',
  ].join('\n');
  fs.writeFileSync(file, body);
  try {
    test.info().attachments.push({ name: `locator-discovery-${result.page}.md`, path: file, contentType: 'text/markdown' });
  } catch {
    // Not inside a test: the file path is logged instead.
  }
  return file;
}

export type { PageMeta };
