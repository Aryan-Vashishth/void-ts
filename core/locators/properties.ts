/**
 * The `.properties` subset the locator registry uses: one `key=value` per line, `#` comments,
 * the key ends at the FIRST `=` (values contain `=` freely, e.g. `role=button name="Log in"`).
 * No line continuations or escapes: a locator is one line.
 */

export function parseProperties(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith('#') || line.startsWith('!')) continue;
    const eq = line.indexOf('=');
    if (eq < 0) continue;
    out.set(line.slice(0, eq).trim(), line.slice(eq + 1).trim());
  }
  return out;
}

export interface PropertiesSection {
  title: string;
  entries: Array<[key: string, value: string]>;
}

export function serializeProperties(header: string[], sections: PropertiesSection[]): string {
  const lines = header.map((h) => `# ${h}`.trimEnd());
  for (const section of sections) {
    if (!section.entries.length) continue;
    lines.push('', `# --- ${section.title} ---`);
    for (const [key, value] of section.entries) lines.push(`${key}=${value}`);
  }
  return `${lines.join('\n')}\n`;
}
