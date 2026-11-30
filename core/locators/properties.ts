/**
 * The `.properties` subset the locator registry uses: one `key=value` per line, `#` comments,
 * the key ends at the FIRST `=` (values contain `=` freely, e.g. `role=button name="Log in"`).
 * No line continuations or escapes: a locator is one line.
 *
 * Hand-written comments survive a sync: the comment lines directly above a key (no blank line
 * between) belong to that key and are written back above it, wherever the key moves. The file
 * header and the `# --- <section> ---` markers are generated, so they are not kept as comments.
 */

const SECTION_MARKER = /^#\s*---.*---\s*$/;

/** One `key=value` line and the comment lines written directly above it. */
export class PropertyLine {
  constructor(
    readonly key: string,
    readonly value: string,
    /** Full comment lines, `#` included, in file order. */
    readonly comments: readonly string[] = []
  ) {}

  render(): string[] {
    return [...this.comments, `${this.key}=${this.value}`];
  }
}

/** A parsed `.properties` file: values and their comments, by key, in file order. */
export class PropertiesFile {
  private constructor(private readonly lines: ReadonlyMap<string, PropertyLine>) {}

  static readonly EMPTY = new PropertiesFile(new Map());

  static parse(text: string): PropertiesFile {
    const lines = new Map<string, PropertyLine>();
    let pendingComments: string[] = [];
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line) {
        pendingComments = []; // a blank line detaches a comment block from the key below it
      } else if (line.startsWith('#') || line.startsWith('!')) {
        if (!SECTION_MARKER.test(line)) pendingComments.push(line);
      } else if (line.includes('=')) {
        const eq = line.indexOf('=');
        const key = line.slice(0, eq).trim();
        lines.set(key, new PropertyLine(key, line.slice(eq + 1).trim(), pendingComments));
        pendingComments = [];
      }
    }
    return new PropertiesFile(lines);
  }

  has(key: string): boolean {
    return this.lines.has(key);
  }

  /** The value for `key`; undefined when the key is absent, '' when it is present but empty. */
  get(key: string): string | undefined {
    return this.lines.get(key)?.value;
  }

  commentsFor(key: string): readonly string[] {
    return this.lines.get(key)?.comments ?? [];
  }

  keys(): string[] {
    return [...this.lines.keys()];
  }
}

/** A titled group of lines, written under a `# --- <title> ---` marker. */
export interface PropertiesSection {
  title: string;
  lines: readonly PropertyLine[];
}

export function serializeProperties(header: readonly string[], sections: readonly PropertiesSection[]): string {
  const out = header.map((h) => `# ${h}`.trimEnd());
  for (const section of sections) {
    if (!section.lines.length) continue;
    out.push('', `# --- ${section.title} ---`);
    for (const line of section.lines) out.push(...line.render());
  }
  return `${out.join('\n')}\n`;
}
