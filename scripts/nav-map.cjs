'use strict';
/**
 * The nav map's layout, shared by every script that reads it (pr-check, dashboard) and by the
 * unit tests. The map is an index plus one file per app area, so a reader opens only the area it
 * needs instead of one ever-growing file (docs/decisions/0014-nav-map-is-an-index.md):
 *
 *   docs/nav-map.md                index: statuses, how to look things up, one row per sub-map
 *   docs/nav-map/_environment.md   environment-wide quirks
 *   docs/nav-map/_auth.md          login, OTP, sessions
 *   docs/nav-map/_api.md           API endpoints
 *   docs/nav-map/<area>.md         the flows of one app area (`#### flow: <name>` entries)
 *
 * CommonJS so the .mjs scripts (through Node's interop) and the TypeScript unit tests can both
 * load it.
 */

const NAV_MAP_INDEX = 'docs/nav-map.md';
const NAV_MAP_DIR = 'docs/nav-map';
/** A sub-map longer than this should be split into narrower areas. */
const SUB_MAP_LINE_LIMIT = 400;
const FLOW_HEADING = /^#{3,4} flow: (.+?)\s*$/gm;

class NavMap {
  /** @param {Map<string, string>} files repo-relative path -> text, index included */
  constructor(files) {
    this.files = files;
  }

  /** True for the index and every file under the nav-map folder. */
  static isNavMapPath(repoRelative) {
    return repoRelative === NAV_MAP_INDEX || repoRelative.startsWith(`${NAV_MAP_DIR}/`);
  }

  /**
   * The map as it was at a git ref.
   * @param {(args: string[]) => string | null} git runs git, returning stdout ('' or null on failure)
   */
  static atRef(git, ref) {
    const listed = (git(['ls-tree', '-r', '--name-only', ref, '--', NAV_MAP_INDEX, NAV_MAP_DIR]) || '')
      .split('\n')
      .map((p) => p.trim())
      .filter((p) => p.endsWith('.md'));
    return new NavMap(new Map(listed.map((p) => [p, git(['show', `${ref}:${p}`]) || ''])));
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
      .filter(([file]) => file !== NAV_MAP_INDEX)
      .map(([file, text]) => ({ file, lines: text.split('\n').length }))
      .filter((f) => f.lines > limit);
  }
}

module.exports = { NavMap, NAV_MAP_INDEX, NAV_MAP_DIR, SUB_MAP_LINE_LIMIT };
