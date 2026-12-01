import type { Locator, Page } from '@playwright/test';
import { LocatorSyntaxError, LocatorTemplateError } from '../errors';

/**
 * Locator values as written in locators.properties, and how they become Playwright locators.
 * The strategy is inferred from the value's prefix (the same idea as void's
 * LocatorStrategy.infer), so a registry value is one readable line:
 *
 *   role=button name="Log in"      getByRole('button', { name: 'Log in', exact: true })
 *   role=link name=/^help/i        getByRole('link', { name: /^help/i })
 *   label="Password"               getByLabel('Password', { exact: true })
 *   placeholder=Search             getByPlaceholder('Search')            (bare = substring, case-insensitive)
 *   text="Welcome back"            getByText('Welcome back', { exact: true })
 *   testid=login-submit            getByTestId('login-submit')
 *   //input[@name='q']             XPath (also "xpath=...")
 *   [data-test="username"]         CSS (the default; also "css=...")
 *
 * Steps chain with " >> ", each scoped inside the previous one:
 *   role=dialog name="Edit user" >> label="Email"
 *
 * Text arguments: "quoted" matches exactly, /regex/flags is a regex, bare text is Playwright's
 * default (substring, case-insensitive). Prefer role, label and test id: they survive markup
 * changes that break CSS and XPath.
 *
 * Design: each strategy is a class that recognises its own syntax and returns a step; each step
 * builds its own Playwright locator. Nothing switches on a strategy name, so adding one is a new
 * pair of classes plus an entry in STRATEGIES (the order there is the matching order).
 */

export type StrategyName = 'ROLE' | 'LABEL' | 'PLACEHOLDER' | 'TEXT' | 'TESTID' | 'XPATH' | 'CSS';

type Scope = Page | Locator;
type AriaRole = Parameters<Page['getByRole']>[0];

/** What a text argument matches: exact for "quoted", a RegExp for /re/flags, else substring. */
class TextMatch {
  private constructor(
    readonly match: string | RegExp,
    readonly exact?: boolean
  ) {}

  static parse(text: string): TextMatch {
    const t = text.trim();
    const regex = /^\/(.+)\/([a-z]*)$/.exec(t);
    if (regex) return new TextMatch(new RegExp(regex[1], regex[2]));
    if (/^".*"$/.test(t)) return new TextMatch(t.slice(1, -1), true);
    return new TextMatch(t);
  }
}

// ── Steps: one parsed segment of a locator value, able to build itself ─────────────────────

export abstract class LocatorStep {
  protected constructor(
    readonly strategy: StrategyName,
    /** ROLE: the ARIA role; TESTID: the id; XPATH/CSS: the selector; text strategies: the raw text. */
    readonly value: string,
    /** ROLE: the accessible name; LABEL/PLACEHOLDER/TEXT: the text to match. */
    readonly match?: string | RegExp,
    readonly exact?: boolean
  ) {}

  /** This step's locator, scoped inside `scope` (the page, or the previous step's locator). */
  abstract apply(scope: Scope): Locator;
}

class RoleStep extends LocatorStep {
  constructor(role: string, name?: TextMatch) {
    super('ROLE', role, name?.match, name?.exact);
  }
  apply(scope: Scope): Locator {
    const options = this.match === undefined ? {} : { name: this.match, exact: this.exact };
    return scope.getByRole(this.value as AriaRole, options);
  }
}

class LabelStep extends LocatorStep {
  constructor(text: string) {
    const t = TextMatch.parse(text);
    super('LABEL', text, t.match, t.exact);
  }
  apply(scope: Scope): Locator {
    return scope.getByLabel(this.match!, { exact: this.exact });
  }
}

class PlaceholderStep extends LocatorStep {
  constructor(text: string) {
    const t = TextMatch.parse(text);
    super('PLACEHOLDER', text, t.match, t.exact);
  }
  apply(scope: Scope): Locator {
    return scope.getByPlaceholder(this.match!, { exact: this.exact });
  }
}

class TextStep extends LocatorStep {
  constructor(text: string) {
    const t = TextMatch.parse(text);
    super('TEXT', text, t.match, t.exact);
  }
  apply(scope: Scope): Locator {
    return scope.getByText(this.match!, { exact: this.exact });
  }
}

class TestIdStep extends LocatorStep {
  constructor(id: string) {
    super('TESTID', id);
  }
  apply(scope: Scope): Locator {
    return scope.getByTestId(this.value);
  }
}

class XPathStep extends LocatorStep {
  constructor(xpath: string) {
    super('XPATH', xpath);
  }
  apply(scope: Scope): Locator {
    return scope.locator(`xpath=${this.value}`);
  }
}

class CssStep extends LocatorStep {
  constructor(css: string) {
    super('CSS', css);
  }
  apply(scope: Scope): Locator {
    return scope.locator(this.value);
  }
}

// ── Strategies: recognise a syntax, produce a step ─────────────────────────────────────────

export abstract class LocatorStrategy {
  /** The prefix shown in error messages, e.g. "role=". */
  abstract readonly prefix: string;
  /** The parsed step when `step` is written in this strategy's syntax, else undefined. */
  abstract parse(step: string): LocatorStep | undefined;
}

class RoleStrategy extends LocatorStrategy {
  readonly prefix = 'role=';
  parse(step: string): LocatorStep | undefined {
    if (!step.startsWith(this.prefix)) return undefined;
    const role = /^role=([a-z]+)(?:\s+name=(.+))?$/.exec(step);
    if (!role) throw new LocatorSyntaxError(`bad role locator "${step}": use role=<role> name="<accessible name>"`);
    return new RoleStep(role[1], role[2] === undefined ? undefined : TextMatch.parse(role[2]));
  }
}

/** A strategy written `<prefix><argument>`: label=, placeholder=, text=, testid=. */
class PrefixStrategy extends LocatorStrategy {
  constructor(
    readonly prefix: string,
    private readonly create: (argument: string) => LocatorStep
  ) {
    super();
  }
  parse(step: string): LocatorStep | undefined {
    return step.startsWith(this.prefix) ? this.create(step.slice(this.prefix.length)) : undefined;
  }
}

class XPathStrategy extends LocatorStrategy {
  readonly prefix = 'xpath=';
  parse(step: string): LocatorStep | undefined {
    if (step.startsWith(this.prefix)) return new XPathStep(step.slice(this.prefix.length));
    return /^\(*\.?\/\//.test(step) ? new XPathStep(step) : undefined;
  }
}

/**
 * The fallback, so it must stay last: `css=...`, or any value no other strategy claimed. A
 * `word=` start is never valid CSS, so it is a mistyped prefix (`testId=`, `lable=`), not a
 * selector; treating it as CSS would pass --check and fail only at runtime with a selector
 * error that hides the typo (void's I7 audit: `class=foo` silently became CSS).
 */
class CssStrategy extends LocatorStrategy {
  readonly prefix = 'css=';
  parse(step: string): LocatorStep {
    if (step.startsWith(this.prefix)) return new CssStep(step.slice(this.prefix.length));
    const prefix = /^([a-z][\w-]*)=/i.exec(step);
    if (prefix) {
      const known = STRATEGIES.map((s) => s.prefix).join(', ');
      throw new LocatorSyntaxError(`unknown locator prefix "${prefix[1]}=" in "${step}": use one of ${known}`);
    }
    return new CssStep(step);
  }
}

/** Matching order: the first strategy that recognises a step wins; CSS is the fallback. */
const STRATEGIES: readonly LocatorStrategy[] = [
  new RoleStrategy(),
  new PrefixStrategy('label=', (text) => new LabelStep(text)),
  new PrefixStrategy('placeholder=', (text) => new PlaceholderStep(text)),
  new PrefixStrategy('text=', (text) => new TextStep(text)),
  new PrefixStrategy('testid=', (id) => new TestIdStep(unquote(id))),
  new XPathStrategy(),
  new CssStrategy(),
];

// ── Public API ─────────────────────────────────────────────────────────────────────────────

/** Parses a registry value into its steps. Throws LocatorSyntaxError on a malformed value. */
export function parseLocator(raw: string): LocatorStep[] {
  const value = raw.trim();
  if (!value) throw new LocatorSyntaxError('empty locator value');
  return value.split(/\s+>>\s+/).map(parseStep);
}

/** Builds the Playwright locator for parsed steps, starting from a page or a scope. */
export function toLocator(root: Scope, steps: readonly LocatorStep[]): Locator {
  return steps.reduce<Scope>((scope, step) => step.apply(scope), root) as Locator;
}

/** Fills `{0}`, `{1}`, ... from args. Throws when the counts don't line up, naming the key. */
export function formatTemplate(template: string, args: readonly (string | number)[], key: string): string {
  const used = new Set<number>();
  const out = template.replace(/\{(\d+)\}/g, (_, i) => {
    const n = Number(i);
    used.add(n);
    if (n >= args.length) {
      throw new LocatorTemplateError(`${key}: locator uses {${n}} but only ${args.length} argument(s) were given (use .with(...)).`);
    }
    return String(args[n]);
  });
  if (args.length > used.size) {
    throw new LocatorTemplateError(`${key}: ${args.length} argument(s) given but the locator has ${used.size} placeholder(s).`);
  }
  return out;
}

function parseStep(step: string): LocatorStep {
  for (const strategy of STRATEGIES) {
    const parsed = strategy.parse(step);
    if (parsed) return parsed;
  }
  // Unreachable: CssStrategy accepts or rejects every step. Kept so a reordering fails loudly.
  throw new LocatorSyntaxError(`no strategy accepted "${step}"`);
}

function unquote(s: string): string {
  const t = s.trim();
  return /^".*"$/.test(t) ? t.slice(1, -1) : t;
}
