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
 */

export type LocatorStrategy = 'ROLE' | 'LABEL' | 'PLACEHOLDER' | 'TEXT' | 'TESTID' | 'XPATH' | 'CSS';

export interface LocatorStep {
  strategy: LocatorStrategy;
  /** ROLE: the ARIA role; TESTID: the id; XPATH/CSS: the selector. */
  value: string;
  /** ROLE: the accessible name; LABEL/PLACEHOLDER/TEXT: the text to match. */
  match?: string | RegExp;
  exact?: boolean;
}

type AriaRole = Parameters<Page['getByRole']>[0];

const TEXT_STRATEGIES: Record<string, LocatorStrategy> = {
  'label=': 'LABEL',
  'placeholder=': 'PLACEHOLDER',
  'text=': 'TEXT',
};

export function parseLocator(raw: string): LocatorStep[] {
  const value = raw.trim();
  if (!value) throw new LocatorSyntaxError('empty locator value');
  return value.split(/\s+>>\s+/).map(parseStep);
}

function parseStep(step: string): LocatorStep {
  const role = /^role=([a-z]+)(?:\s+name=(.+))?$/.exec(step);
  if (role) {
    const name = role[2] === undefined ? undefined : parseText(role[2]);
    return { strategy: 'ROLE', value: role[1], match: name?.match, exact: name?.exact };
  }
  if (step.startsWith('role=')) throw new LocatorSyntaxError(`bad role locator "${step}": use role=<role> name="<accessible name>"`);
  for (const [prefix, strategy] of Object.entries(TEXT_STRATEGIES)) {
    if (step.startsWith(prefix)) {
      const t = parseText(step.slice(prefix.length));
      return { strategy, value: step, match: t.match, exact: t.exact };
    }
  }
  if (step.startsWith('testid=')) return { strategy: 'TESTID', value: unquote(step.slice(7)) };
  if (step.startsWith('xpath=')) return { strategy: 'XPATH', value: step.slice(6) };
  if (/^\(*\.?\/\//.test(step)) return { strategy: 'XPATH', value: step };
  if (step.startsWith('css=')) return { strategy: 'CSS', value: step.slice(4) };
  // A `word=` start is never valid CSS, so it is a mistyped prefix (`testId=`, `lable=`), not a
  // selector. Falling through to CSS would pass --check and fail only at runtime with a
  // selector error that hides the typo (void's I7 audit: `class=foo` silently became CSS).
  const prefix = /^([a-z][\w-]*)=/i.exec(step);
  if (prefix) throw new LocatorSyntaxError(`unknown locator prefix "${prefix[1]}=" in "${step}": use one of ${KNOWN_PREFIXES.join(', ')}`);
  return { strategy: 'CSS', value: step };
}

const KNOWN_PREFIXES = ['role=', 'label=', 'placeholder=', 'text=', 'testid=', 'xpath=', 'css='];

function parseText(text: string): { match: string | RegExp; exact?: boolean } {
  const t = text.trim();
  const regex = /^\/(.+)\/([a-z]*)$/.exec(t);
  if (regex) return { match: new RegExp(regex[1], regex[2]) };
  if (/^".*"$/.test(t)) return { match: t.slice(1, -1), exact: true };
  return { match: t };
}

function unquote(s: string): string {
  const t = s.trim();
  return /^".*"$/.test(t) ? t.slice(1, -1) : t;
}

/** Builds the Playwright locator for parsed steps, starting from a page or a scope. */
export function toLocator(root: Page | Locator, steps: LocatorStep[]): Locator {
  let current: Page | Locator = root;
  for (const s of steps) {
    switch (s.strategy) {
      case 'ROLE':
        current = current.getByRole(s.value as AriaRole, s.match === undefined ? {} : { name: s.match, exact: s.exact });
        break;
      case 'LABEL':
        current = current.getByLabel(s.match!, { exact: s.exact });
        break;
      case 'PLACEHOLDER':
        current = current.getByPlaceholder(s.match!, { exact: s.exact });
        break;
      case 'TEXT':
        current = current.getByText(s.match!, { exact: s.exact });
        break;
      case 'TESTID':
        current = current.getByTestId(s.value);
        break;
      case 'XPATH':
        current = current.locator(`xpath=${s.value}`);
        break;
      case 'CSS':
        current = current.locator(s.value);
        break;
    }
  }
  return current as Locator;
}

/** Fills `{0}`, `{1}`, ... from args. Throws when the counts don't line up, naming the key. */
export function formatTemplate(template: string, args: readonly (string | number)[], key: string): string {
  const used = new Set<number>();
  const out = template.replace(/\{(\d+)\}/g, (_, i) => {
    const n = Number(i);
    used.add(n);
    if (n >= args.length) throw new LocatorTemplateError(`${key}: locator uses {${n}} but only ${args.length} argument(s) were given (use .with(...)).`);
    return String(args[n]);
  });
  if (args.length > used.size) {
    throw new LocatorTemplateError(`${key}: ${args.length} argument(s) given but the locator has ${used.size} placeholder(s).`);
  }
  return out;
}
