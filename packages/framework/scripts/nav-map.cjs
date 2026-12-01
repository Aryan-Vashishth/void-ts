'use strict';
/**
 * The nav map's layout, shared by every script that reads it (pr-check, dashboard) and by the
 * unit tests. Each app keeps its own map, an index plus one file per app area, so a reader opens
 * only the area it needs instead of one ever-growing file
 * (docs/decisions/0014-nav-map-is-an-index.md):
 *
 *   apps/<app>/docs/nav-map.md                index: statuses, how to look things up, one row per sub-map
 *   apps/<app>/docs/nav-map/_environment.md   environment-wide quirks
 *   apps/<app>/docs/nav-map/_auth.md          login, OTP, sessions
 *   apps/<app>/docs/nav-map/_api.md           API endpoints
 *   apps/<app>/docs/nav-map/<area>.md         the flows of one app area (`#### flow: <name>` entries)
 *
 * Paths are repo-relative with forward slashes (what git prints). `appDir` is the app's folder,
 * repo-relative (`apps/shop`); '' means a map at the repository root, which the unit tests use.
 *
 * CommonJS so the .mjs scripts (through Node's interop) and the TypeScript unit tests can both
 * load it.
 */

/** Relative to the app folder. */
const NAV_MAP_INDEX = 'docs/nav-map.md';
const NAV_MAP_DIR = 'docs/nav-map';
/** A sub-map longer than this should be split into narrower areas. */
const SUB_MAP_LINE_LIMIT = 400;
/** The nav-map folder's own description: not a sub-map. */
const NAV_MAP_README = 'README.md';
const FLOW_HEADING = /^#{3,4} flow: (.+?)\s*$/gm;

/** `appDir/relative`, or `relative` alone for the root (no leading slash either way). */
const within = (appDir, relative) => (appDir ? `${appDir.replace(/\/+$/, '')}/${relative}` : relative);

class NavMap {
  /**
   * @param {Map<string, string>} files repo-relative path -> text, index included
   * @param {string} [appDir] the app folder the map belongs to, repo-relative
   */
  constructor(files, appDir = '') {
    // Only the index and the sub-maps are the map: the folder's README.md and the screen pages
    // under screens/ live beside it but hold no flows and are not size-limited.
    this.files = new Map([...files].filter(([file]) => NavMap.isMapFile(file, appDir)));
    this.index = NavMap.indexPath(appDir);
  }

  /** True for the app's index and for the .md files directly in its nav-map folder, README.md excepted. */
  static isMapFile(repoRelative, appDir = '') {
    if (repoRelative === NavMap.indexPath(appDir)) return true;
    const dir = `${NavMap.dirPath(appDir)}/`;
    if (!repoRelative.startsWith(dir)) return false;
    const name = repoRelative.slice(dir.length);
    return name.endsWith('.md') && !name.includes('/') && name !== NAV_MAP_README;
  }

  /** The repo-relative path of an app's index file. */
  static indexPath(appDir = '') {
    return within(appDir, NAV_MAP_INDEX);
  }

  /** The repo-relative path of an app's sub-map folder. */
  static dirPath(appDir = '') {
    return within(appDir, NAV_MAP_DIR);
  }

  /** True for the app's index and every file under its nav-map folder. */
  static isNavMapPath(repoRelative, appDir = '') {
    return repoRelative === NavMap.indexPath(appDir) || repoRelative.startsWith(`${NavMap.dirPath(appDir)}/`);
  }

  /**
   * An app's map as it was at a git ref (empty when the app had no map there).
   * @param {(args: string[]) => string | null} git runs git, returning stdout ('' or null on failure)
   */
  static atRef(git, ref, appDir = '') {
    const listed = (git(['ls-tree', '-r', '--name-only', ref, '--', NavMap.indexPath(appDir), NavMap.dirPath(appDir)]) || '')
      .split('\n')
      .map((p) => p.trim())
      .filter((p) => p.endsWith('.md'));
    return new NavMap(new Map(listed.map((p) => [p, git(['show', `${ref}:${p}`]) || ''])), appDir);
  }

  /** Every file's text, joined: for searches that don't care which file matched. */
  get text() {
    return [...this.files.values()].join('\n');
  }

  /** Each flow name with the file that defines it, in file order. */
  flows() {
    const out = [];
    for (const [file, text] of this.files) {
      for (const match of text.matchAll(FLOW_HEADING)) out.push({ name: match[1], file });
    }
    return out;
  }

  flowNames() {
    return new Set(this.flows().map((f) => f.name));
  }

  /** Flow names defined in more than one place, with every file that defines them. */
  duplicateFlows() {
    const byName = new Map();
    for (const { name, file } of this.flows()) byName.set(name, [...(byName.get(name) || []), file]);
    return [...byName].filter(([, files]) => files.length > 1).map(([name, files]) => ({ name, files }));
  }

  /** Sub-maps longer than `limit` lines (the index is not counted). */
  oversized(limit = SUB_MAP_LINE_LIMIT) {
    return [...this.files]
      .filter(([file]) => file !== this.index)
      .map(([file, text]) => ({ file, lines: text.split('\n').length }))
      .filter((f) => f.lines > limit);
  }
}

module.exports = { NavMap, NAV_MAP_INDEX, NAV_MAP_DIR, SUB_MAP_LINE_LIMIT };
