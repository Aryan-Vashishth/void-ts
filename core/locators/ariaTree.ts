/**
 * Parses Playwright's ARIA snapshot text (`locator.ariaSnapshot()`, the same YAML that
 * saveAriaSnapshot saves) into a tree:
 *
 *   - main:
 *     - form "Login":
 *       - textbox "Username"
 *       - button "Login" [disabled]
 *     - heading "Welcome" [level=2]
 *     - alert: Something went wrong
 *     - link "Help":
 *       - /url: /help
 *
 * Each `- role "name" [attr] [attr=value]` line is a node; `: text` after it is inline text;
 * `- /prop: value` lines are properties of the parent (a link's url, a textbox's placeholder).
 * Keys YAML had to quote ('heading "a: b"') are unquoted first.
 */
export interface AriaNode {
  role: string;
  /** Accessible name, if the snapshot shows one. */
  name?: string;
  attrs: Record<string, string | true>;
  /** Inline text after the colon (`- alert: Something went wrong`, `- text: ...`). */
  text?: string;
  props: Record<string, string>;
  children: AriaNode[];
  parent?: AriaNode;
}

const NODE = /^([a-z][a-z-]*)(?:\s+"((?:[^"\\]|\\.)*)")?((?:\s*\[[^\]]*\])*)\s*(?::\s*(.*))?$/;

export function parseAriaSnapshot(snapshot: string): AriaNode[] {
  const roots: AriaNode[] = [];
  const stack: Array<{ indent: number; node: AriaNode }> = [];
  for (const raw of snapshot.split(/\r?\n/)) {
    const m = /^(\s*)- (.*)$/.exec(raw);
    if (!m) continue;
    const indent = m[1].length;
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    const parent = stack[stack.length - 1]?.node;
    const body = unquoteYamlKey(m[2].trim());

    const prop = /^\/([\w-]+):\s*(.*)$/.exec(body);
    if (prop) {
      if (parent) parent.props[prop[1]] = prop[2];
      continue;
    }
    const n = NODE.exec(body);
    if (!n) continue;
    const node: AriaNode = {
      role: n[1],
      name: n[2] === undefined ? undefined : unescapeName(n[2]),
      attrs: parseAttrs(n[3] ?? ''),
      text: n[4]?.trim() ? unquoteScalar(n[4].trim()) : undefined,
      props: {},
      children: [],
      parent,
    };
    (parent ? parent.children : roots).push(node);
    stack.push({ indent, node });
  }
  return roots;
}

/** Depth-first, document order. */
export function* walkAria(nodes: AriaNode[]): Generator<AriaNode> {
  for (const n of nodes) {
    yield n;
    yield* walkAria(n.children);
  }
}

function parseAttrs(s: string): Record<string, string | true> {
  const out: Record<string, string | true> = {};
  for (const m of s.matchAll(/\[([^\]=]+)(?:=([^\]]*))?\]/g)) out[m[1].trim()] = m[2] === undefined ? true : m[2].trim();
  return out;
}

function unescapeName(raw: string): string {
  try {
    return JSON.parse(`"${raw}"`) as string;
  } catch {
    return raw;
  }
}

/** `'heading "a: b"':` -> `heading "a: b":` (YAML single-quoted key, '' is a quote). */
function unquoteYamlKey(body: string): string {
  if (!body.startsWith("'")) return body;
  for (let i = 1; i < body.length; i++) {
    if (body[i] !== "'") continue;
    if (body[i + 1] === "'") {
      i++;
      continue;
    }
    return body.slice(1, i).replace(/''/g, "'") + body.slice(i + 1);
  }
  return body;
}

function unquoteScalar(s: string): string {
  if (s.startsWith('"') && s.endsWith('"')) return unescapeName(s.slice(1, -1));
  if (s.startsWith("'") && s.endsWith("'")) return s.slice(1, -1).replace(/''/g, "'");
  return s;
}
