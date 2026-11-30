import { expect, type Locator, type Page } from '@playwright/test';
import { debug, info } from '@void.01/advanced-logger';

/**
 * The one place page objects touch the browser for user-style interactions (click, fill,
 * key presses, typing, navigation). Centralizing them gives every action the same logging:
 *   info : the functional action and the field it acts on ("Click: Search", "Input: Opportunity
 *           Name (120 chars)", "Press Enter", "Navigate")
 *   debug: the low-level detail: the locator string, the FULL typed value (never a password), the URL
 * The field name is taken from the locator's own text (role name, text, label, placeholder,
 * test id, hasText) and falls back to the `label` the caller passes (conventionally the
 * variable or parameter name) when the locator carries no readable text.
 * so page objects never call locator.click()/fill()/press() or page.goto() directly.
 *
 * Also owns the `watch`-profile highlight outline (see highlight()). No post-action waits
 * live here: each page object method waits on its own specific condition afterward.
 */
export interface Labelled {
  /** Fallback field name, used only when the locator has no readable text of its own. */
  label?: string;
}

// Last breadcrumb logged per page, so the trail is logged only when it changes.
const lastBreadcrumb = new WeakMap<Page, string>();

export class PlaywrightHelper {
  constructor(private readonly page: Page) {}

  async click(locator: Locator, options: Parameters<Locator['click']>[0] & Labelled = {}): Promise<void> {
    const { label, ...clickOptions } = options;
    const name = describe(locator, label);
    await this.logBreadcrumbIfChanged();
    await this.highlightIfWatching(locator);
    info.click(`Click: ${name}`);
    debug.click(locator.toString());
    await locator.click(clickOptions);
  }

  /**
   * Scrolls an element into view without acting on it, so page objects don't call
   * scrollIntoViewIfNeeded() directly. Logged, so a watched run shows where the page moved.
   */
  async scrollIntoView(locator: Locator, options: Labelled = {}): Promise<void> {
    const name = describe(locator, options.label);
    await this.logBreadcrumbIfChanged();
    info.log(`Scroll to: ${name}`);
    debug.log(locator.toString());
    await locator.scrollIntoViewIfNeeded();
  }

  /**
   * Opens a dropdown / combobox / autocomplete. Logged as a dropdown, not a plain click.
   * `field` is the dropdown's real field name ("Program"); it wins over the locator's text,
   * which for comboboxes is usually just placeholder text ("Select Program").
   */
  async openDropdown(locator: Locator, options: Labelled & { field?: string } = {}): Promise<void> {
    const name = options.field ?? describe(locator, options.label);
    await this.logBreadcrumbIfChanged();
    await this.highlightIfWatching(locator);
    info.dropdown(`Open dropdown: ${name}`);
    debug.dropdown(locator.toString());
    await locator.click();
  }

  /**
   * Picks an option in an already-open dropdown. Logs the option's own text, read just before
   * the click ("Select: Yes"), and the dropdown it belongs to when \`dropdown\` is given.
   */
  async selectOption(option: Locator, options: Labelled & { dropdown?: string } = {}): Promise<void> {
    const text = (await option.innerText({ timeout: 2_000 }).catch(() => '')).trim().split('\n')[0];
    const name = text || describe(option, options.label);
    await this.highlightIfWatching(option);
    info.dropdown(`Select: ${name}${options.dropdown ? ` (in ${options.dropdown})` : ''}`);
    debug.dropdown(option.toString());
    await option.click();
  }

  /**
   * Picks an option of a native `<select>` by its visible label. Native selects open an OS
   * menu Playwright can't click into, so this goes through selectOption. Logged like a
   * dropdown pick ("Select: 25 per page").
   */
  async selectNativeOption(select: Locator, optionLabel: string, options: Labelled = {}): Promise<void> {
    await this.logBreadcrumbIfChanged();
    await this.highlightIfWatching(select);
    info.dropdown(`Select: ${optionLabel} (in ${describe(select, options.label)})`);
    debug.dropdown(select.toString());
    await select.selectOption({ label: optionLabel });
  }

  async fill(
    locator: Locator,
    value: string,
    options: NonNullable<Parameters<Locator['fill']>[1]> & Labelled = {}
  ): Promise<void> {
    const { label, ...fillOptions } = options;
    const name = describe(locator, label);
    await this.logBreadcrumbIfChanged();
    await this.highlightIfWatching(locator);
    const kind = await inputKind(locator);
    info.input(`Input: ${name} = ${shown(name, value, kind !== 'other')} (${value.length} chars)`);
    debug.input(locator.toString());
    // A confirmed password input, or a field whose name says it is secret: keep the value out of Playwright's own
    // records (see fillSecret). An unconfirmed field with an ordinary name keeps the real fill and its checks.
    if (kind === 'password' || SECRET_FIELD.test(name)) await fillSecret(locator, value, { timeout: fillOptions.timeout });
    else await locator.fill(value, fillOptions);
  }

  /**
   * Fills several plain inputs as one logged action, for wide data-entry rows. fill() spends four browser calls per
   * field (breadcrumb, highlight, input kind, fill), which adds up fast on a wide grid inside a cross-site iframe.
   * Here the breadcrumb and the watch-profile highlight of `area` happen once, then each field is a single fill; values go to DEBUG per field, so
   * the caller logs the row at INFO. Not for secret fields: there is no password masking.
   */
  async fillAll(entries: Array<[Locator, string]>, options: { label: string; area?: Locator }): Promise<void> {
    await this.logBreadcrumbIfChanged();
    if (options.area) await this.highlightIfWatching(options.area);
    info.input(`Input: ${options.label} (${entries.length} fields)`);
    for (const [locator, value] of entries) {
      debug.input(`${locator.toString()} = ${JSON.stringify(value)}`);
      await locator.fill(value);
    }
  }

  /** Types key by key (for autocompletes that need real key events). Does not clear first. */
  async typeSequentially(locator: Locator, text: string, options: { delay?: number } & Labelled = {}): Promise<void> {
    const { label, ...typeOptions } = options;
    const name = describe(locator, label);
    await this.logBreadcrumbIfChanged();
    await this.highlightIfWatching(locator);
    info.input(`Type: ${name} = ${shown(name, text, (await inputKind(locator)) !== 'other')} (${text.length} chars)`);
    debug.input(locator.toString());
    await locator.pressSequentially(text, typeOptions);
  }

  /** Hovers an element (for toolbars that only exist while the pointer is over their component). */
  async hover(locator: Locator, options: Parameters<Locator['hover']>[0] & Labelled = {}): Promise<void> {
    const { label, ...hoverOptions } = options;
    await this.logBreadcrumbIfChanged();
    await this.highlightIfWatching(locator);
    info.hover(`Hover: ${describe(locator, label)}`);
    debug.hover(locator.toString());
    await locator.hover(hoverOptions);
  }

  /**
   * Sets a checkbox or radio to `checked`. Playwright clicks only when the state differs and
   * then verifies the new state, so this is idempotent and fails if the control didn't change.
   */
  async setChecked(locator: Locator, checked: boolean, options: Labelled = {}): Promise<void> {
    await this.logBreadcrumbIfChanged();
    await this.highlightIfWatching(locator);
    info.checkbox(`${checked ? 'Check' : 'Uncheck'}: ${describe(locator, options.label)}`);
    debug.checkbox(`${locator.toString()} -> ${checked}`);
    await locator.setChecked(checked);
  }

  /** Empties a text field. Logged as a clear, not as an input of an empty value. */
  async clear(locator: Locator, options: Labelled = {}): Promise<void> {
    await this.logBreadcrumbIfChanged();
    await this.highlightIfWatching(locator);
    info.clear(`Clear: ${describe(locator, options.label)}`);
    debug.clear(locator.toString());
    await locator.clear();
  }

  /** Moves the pointer to a page position, e.g. off a component so its hover state resets. */
  async moveMouse(x: number, y: number): Promise<void> {
    info.hover(`Move mouse to (${x}, ${y})`);
    await this.page.mouse.move(x, y);
  }

  /**
   * Types into whatever element has focus, key by key. For widgets whose input reports itself
   * disabled but still takes keys (a mat-select's search box), where typeSequentially, which
   * acts on a locator, would refuse. Open the widget first so the right element is focused.
   */
  async typeIntoFocused(text: string, options: Labelled = {}): Promise<void> {
    info.input(`Type: ${options.label ?? 'focused element'} (${text.length} chars)`);
    debug.input(`page.keyboard <- ${text}`);
    await this.page.keyboard.type(text);
  }

  /**
   * Clicks through the DOM (`element.click()`) and not with a pointer. For list options that a
   * pointer click misses: a virtual-scroll list positions the lower items outside the viewport.
   * Logged like a click. The element must exist; it need not be visible or in view.
   */
  async domClick(locator: Locator, options: Labelled = {}): Promise<void> {
    await this.logBreadcrumbIfChanged();
    info.click(`Click: ${describe(locator, options.label)}`);
    debug.click(`${locator.toString()} (DOM click)`);
    await locator.evaluate((el) => (el as HTMLElement).click());
  }

  /** Centres an element in its scroll container before a click that a floating label or toolbar would cover.
   * scrollIntoView above does the minimal scroll; this one is for elements near an edge that something overlaps. */
  async scrollToCenter(locator: Locator): Promise<void> {
    debug.hover(`scrollToCenter ${locator.toString()}`);
    await locator.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  }

  /** Scrolls the window to the bottom of the document, as a user does to make an infinite-scroll list load
   * its next page (scrollIntoView does nothing when the last item is already on screen). */
  async scrollPageToBottom(): Promise<void> {
    debug.hover('scrollPageToBottom');
    await this.page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
  }

  /** Reloads a page (this helper's own page, or another page of the context). */
  async reload(page: Page = this.page, options?: Parameters<Page['reload']>[0]): Promise<void> {
    info.navigate(`Reload: ${pathOf(page.url())}`);
    await page.reload(options);
  }

  /** Presses a key on a specific element, or on the page's keyboard when no locator is given. */
  async press(key: string, locator?: Locator, options: Labelled = {}): Promise<void> {
    await this.logBreadcrumbIfChanged();
    info.key(locator ? `Press ${key}: ${describe(locator, options.label)}` : `Press ${key}`);
    debug.key(locator ? `${locator.toString()} <- ${key}` : `page.keyboard <- ${key}`);
    if (locator) await locator.press(key);
    else await this.page.keyboard.press(key);
  }

  /**
   * Goes to a URL and logs where the browser actually ended up (after redirects), plus the
   * page title: "Navigate: /home | My App", or "Navigate: /settings -> /login | Sign in" when
   * the app redirected.
   */
  async navigate(url: string, options?: Parameters<Page['goto']>[1]): Promise<void> {
    debug.navigate(`goto ${url} (${options?.waitUntil ?? 'load'})`);
    await this.page.goto(url, options);
    const landed = pathOf(this.page.url());
    const title = await this.page.title().catch(() => '');
    const route = landed === pathOf(url) ? landed : `${pathOf(url)} -> ${landed}`;
    info.navigate(`Navigate: ${route}${title ? ` | ${title}` : ''}`);
    await this.logBreadcrumbIfChanged();
  }

  /**
   * Logs the page's breadcrumb trail ("Home > Settings > Manual Process Triggers") at info
   * when it differs from the last one logged for this page. Read at the start of each action,
   * so it reports where the previous action landed without adding any wait: it never waits
   * for the breadcrumb to render, and a page without one (or one mid-navigation) is skipped
   * silently.
   */
  async logBreadcrumbIfChanged(): Promise<void> {
    // Off unless QA_BREADCRUMB_SELECTOR names the app's breadcrumb items (e.g. "nav[aria-label=breadcrumb] li").
    const selector = process.env.QA_BREADCRUMB_SELECTOR?.trim();
    if (!selector) return;
    try {
      const items = await this.page.locator(selector).allInnerTexts();
      const trail = items.map((t) => t.trim()).filter(Boolean).join(' > ');
      if (trail && trail !== lastBreadcrumb.get(this.page)) {
        lastBreadcrumb.set(this.page, trail);
        info.navigate(`Breadcrumb: ${trail}`);
      }
    } catch {
      // Best-effort: a closed or navigating page must not fail the action that triggered this.
    }
  }

  /** Outline only in the `watch` profile, so a human watching a headed run can follow along. */
  private async highlightIfWatching(locator: Locator): Promise<void> {
    if (process.env.QA_PROFILE === 'watch') await this.highlight(locator);
  }

  /**
   * Best-effort visual outline. Never throws: a locator that resolves to zero or several
   * elements, or a page mid-navigation, must not block the actual action over a cosmetic aid.
   * Costs one evaluate() round-trip; the outline is removed in-browser via setTimeout.
   */
  private async highlight(locator: Locator): Promise<void> {
    try {
      await locator.evaluate((el) => {
        const previousOutline = (el as HTMLElement).style.outline;
        (el as HTMLElement).style.outline = '3px solid #ff00ff';
        setTimeout(() => {
          (el as HTMLElement).style.outline = previousOutline;
        }, 300);
      });
    } catch {
      // Best-effort only.
    }
  }
}

/**
 * A typed value as logged, complete and JSON-quoted so leading/trailing spaces and newlines
 * are visible. Masked when the field is a password input, or when its name looks secret
 * (a field found by CSS has no readable name, so the name check alone would miss it). Long
 * values are cut by the logger itself (infoLogsCharLimit in logger.config.ts), which keeps the
 * full text in the debug log.
 */
function shown(fieldName: string, value: string, isPassword: boolean): string {
  if (isPassword || SECRET_FIELD.test(fieldName)) return '****';
  return JSON.stringify(value);
}

/** Field names whose values are never shown in a log or a Playwright record. */
const SECRET_FIELD = /pass(word|phrase)|secret|token|otp|verification code/i;

/**
 * Whether the target is an `<input type="password">`: 'unknown' if it can't be inspected within
 * 5 s (several matches, or not rendered yet). The log masks 'unknown' too: masking one log line
 * is better than risking a password in clear. The fill that follows then waits on its own
 * timeout, so a field that renders after 5 s still gets filled, and no later than without this
 * check (the fill's wait starts while the field is still missing). The only cost is on a locator
 * that never matches: it fails up to 5 s later.
 */
async function inputKind(locator: Locator): Promise<'password' | 'other' | 'unknown'> {
  return locator
    .evaluate((el) => (el instanceof HTMLInputElement && el.type === 'password' ? 'password' : 'other') as 'password' | 'other', undefined, { timeout: 5_000 })
    .catch(() => 'unknown' as const);
}

/**
 * Fills a secret without putting it in Playwright's action records. `locator.fill(value)` stores the value in the
 * action's parameters, which the HTML report prints as the step title (`Fill "<password>"`) and the trace keeps.
 * This sets it in the page instead (the native value setter, then `input` and `change`, which framework forms and
 * plain HTML forms both read), and an evaluate argument is not recorded as an action parameter (checked on
 * Playwright 1.62, 2026-11-16).
 *
 * NOT covered: a trace's DOM snapshots save every input's current value, `type="password"` included, so a trace
 * taken while the field holds the password still contains it, whatever typed it. Traces are on in the watch and
 * standard profiles: treat trace.zip files from a login as secret.
 */
export async function fillSecret(locator: Locator, value: string, options: { timeout?: number } = {}): Promise<void> {
  const timeout = options.timeout ?? 30_000;
  // What fill() would have waited for before typing.
  await expect(locator).toBeEditable({ timeout });
  await locator.evaluate(
    (el, v) => {
      const input = el as HTMLInputElement | HTMLTextAreaElement;
      const proto = input instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      input.focus();
      Object.getOwnPropertyDescriptor(proto, 'value')!.set!.call(input, v);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    },
    value,
    { timeout }
  );
}

/**
 * Readable field name for a locator: the last text-bearing selector part in its string form
 * (getByRole name, getByText/Label/Placeholder/TestId, hasText), so the innermost one wins.
 * Regex names are shown by their source minus anchors. Falls back to the caller's label, then
 * a generic marker.
 */
const QUOTED = String.raw`'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"|\/(?:[^/\\]|\\.)+\/[a-z]*`;
const NAME_PARTS = new RegExp(
  String.raw`(?:name|hasText):\s*(${QUOTED})|getBy(?:Text|Label|Placeholder|TestId|AltText|Title)\(\s*(${QUOTED})`,
  'g'
);

/**
 * Turns a name-regex source into plain text: drops anchors, whitespace tokens (\s*) and the
 * optional-asterisk token (\*?) the form's "Question *" labels are matched with, and
 * unescapes the rest.
 */
function readableRegex(source: string): string {
  return source
    .replace(/^\^|\$$/g, '')
    .replace(/\\\*\?/g, '')
    .replace(/\\s[*+?]?/g, ' ')
    .replace(/\\(.)/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
}

function describe(locator: Locator, label?: string): string {
  let last: string | undefined;
  for (const m of locator.toString().matchAll(NAME_PARTS)) last = m[1] ?? m[2];
  if (last) {
    const text = last.startsWith('/')
      ? readableRegex(last.replace(/\/[a-z]*$/, '').slice(1))
      : last.slice(1, -1);
    if (text.trim()) return text;
  }
  return label ?? 'unnamed element';
}

/** Path + query of a URL (absolute or relative), without the origin. */
function pathOf(url: string): string {
  try {
    const u = new URL(url, 'http://placeholder');
    return u.pathname + u.search;
  } catch {
    return url;
  }
}
