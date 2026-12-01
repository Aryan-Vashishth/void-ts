/**
 * The `#id` of each element's callout on a screen manual: derived from the element's path, so it
 * stays the same every time the manual is regenerated and a reader can cite it ("click
 * #login-button").
 *
 *   LoginForm.Buttons.LOGIN_BUTTON              -> login-button
 *   Header.Buttons.SAVE and Footer.Buttons.SAVE -> header-buttons-save, footer-buttons-save
 *
 * The id is the shortest tail of the path, kebab-cased, that no other element of the page shares:
 * the element's own name, or its name qualified by as many enclosing groups as it takes.
 * Paths are unique within a page (definePage enforces it), so the full path always is.
 */
export class CalloutIds {
  /** Element path ("LoginForm.Buttons.LOGIN_BUTTON") -> id ("login-button"), for every path. */
  static assign(paths: readonly string[]): Map<string, string> {
    return new Map(paths.map((p) => [p, CalloutIds.idFor(p, paths)]));
  }

  private static idFor(path: string, all: readonly string[]): string {
    const others = all.filter((other) => other !== path);
    const segments = path.split('.').length;
    let depth = 1;
    while (depth < segments && others.some((other) => CalloutIds.tail(other, depth) === CalloutIds.tail(path, depth))) depth++;
    return CalloutIds.tail(path, depth);
  }

  /** The last `depth` segments of the path, kebab-cased: depth 1 is the element's own name. */
  private static tail(path: string, depth: number): string {
    return path
      .split('.')
      .slice(-depth)
      .map((segment) =>
        segment
          .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
          .replace(/_/g, '-')
          .toLowerCase()
      )
      .join('-');
  }
}
