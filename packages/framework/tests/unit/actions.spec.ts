/**
 * Unit tests for the action layer (core/actions/) and the runtime that runs it
 * (core/runtime/VoidApp.ts). Actions and queries perform themselves against a recording
 * context, so each one's exact PlaywrightHelper call is checked without a browser.
 * Run with `npm run test:unit`.
 */
import { apiTest as test, expect } from '../../fixtures/api';
import {
  Action,
  NavigateAction,
  TextQuery,
  flow,
  navigateTo,
  type ActionContext,
} from '../../core/actions';
import { checkable, clickable, dropdown, listable, readOnly, selectable, typeable } from '../../core/elements/capabilities';
import { definePage } from '../../core/elements/definePage';
import type { UIElement } from '../../core/elements/UIElement';
import { VoidApp } from '../../core/runtime/VoidApp';

const Page = definePage('ActionTestPage', {
  Form: {
    NAME_FIELD: typeable(),
    PASSWORD_FIELD: typeable(),
    REMEMBER_ME: checkable(),
    PAGE_SIZE: selectable(),
    COUNTRY: dropdown(),
    SAVE_BUTTON: clickable(),
  },
  Results: { TITLE: readOnly(), ROWS: listable() },
});
const { Form, Results } = Page;

/** Stands in for a Playwright Locator: names itself, records scoping, answers reads. */
class FakeLocator {
  constructor(
    readonly name: string,
    private readonly answers: Record<string, unknown> = {}
  ) {}
  toString(): string {
    return this.name;
  }
  filter(options: { hasText: RegExp }): FakeLocator {
    return new FakeLocator(`${this.name}.filter(${options.hasText})`, this.answers);
  }
  first(): FakeLocator {
    return new FakeLocator(`${this.name}.first()`, this.answers);
  }
  async evaluate(): Promise<unknown> {
    return this.answers.text;
  }
  async allInnerTexts(): Promise<unknown> {
    return this.answers.allTexts;
  }
  async count(): Promise<unknown> {
    return this.answers.count;
  }
  async isVisible(): Promise<unknown> {
    return this.answers.visible;
  }
  async isChecked(): Promise<unknown> {
    return this.answers.checked;
  }
  async getAttribute(name: string): Promise<unknown> {
    return `${name}-value`;
  }
}

/** An ActionContext whose `ui` records each PlaywrightHelper call as "method(args)". */
class RecordingContext implements ActionContext {
  readonly calls: string[] = [];
  readonly ui = new Proxy({} as ActionContext['ui'], {
    get: (_, method: string) =>
      async (...args: unknown[]) => {
        this.calls.push(`${method}(${args.map((a) => (typeof a === 'object' && a && !(a instanceof FakeLocator) ? JSON.stringify(a) : String(a))).join(', ')})`);
      },
  });

  constructor(private readonly answers: Record<string, unknown> = {}) {}

  locate(element: UIElement<any>, role: string = element.primaryRole): never {
    return new FakeLocator(`${element.name}.${role}`, this.answers) as never;
  }
}

async function performed(action: Action): Promise<string[]> {
  const context = new RecordingContext();
  await action.perform(context);
  return context.calls;
}

test.describe('element actions perform themselves through PlaywrightHelper', () => {
  test('click and hover', async () => {
    expect(await performed(Form.SAVE_BUTTON.click())).toEqual(['click(SAVE_BUTTON.TRIGGER, {"label":"Save Button"})']);
    expect(await performed(Form.SAVE_BUTTON.hover())).toEqual(['hover(SAVE_BUTTON.TRIGGER, {"label":"Save Button"})']);
  });

  test('type, append, clear and press', async () => {
    expect(await performed(Form.NAME_FIELD.type('Ada'))).toEqual(['fill(NAME_FIELD.INPUT, Ada, {"label":"Name Field"})']);
    expect(await performed(Form.NAME_FIELD.append('!'))).toEqual([
      'press(End, NAME_FIELD.INPUT, {"label":"Name Field"})',
      'typeSequentially(NAME_FIELD.INPUT, !, {"label":"Name Field"})',
    ]);
    expect(await performed(Form.NAME_FIELD.clear())).toEqual(['clear(NAME_FIELD.INPUT, {"label":"Name Field"})']);
    expect(await performed(Form.NAME_FIELD.press('Enter'))).toEqual(['press(Enter, NAME_FIELD.INPUT, {"label":"Name Field"})']);
  });

  test('check and uncheck set the state', async () => {
    expect(await performed(Form.REMEMBER_ME.check())).toEqual(['setChecked(REMEMBER_ME.INPUT, true, {"label":"Remember Me"})']);
    expect(await performed(Form.REMEMBER_ME.uncheck())).toEqual(['setChecked(REMEMBER_ME.INPUT, false, {"label":"Remember Me"})']);
  });

  test('a native select picks by label', async () => {
    expect(await performed(Form.PAGE_SIZE.select('25 per page'))).toEqual([
      'selectNativeOption(PAGE_SIZE.INPUT, 25 per page, {"label":"Page Size"})',
    ]);
  });

  test('a dropdown opens its trigger, then picks the option whose whole text matches', async () => {
    expect(await performed(Form.COUNTRY.select('U.K.'))).toEqual([
      'openDropdown(COUNTRY.TRIGGER, {"field":"Country"})',
      String.raw`selectOption(COUNTRY.OPTION.filter(/^\s*U\.K\.\s*$/).first(), {"dropdown":"Country"})`,
    ]);
  });
});

test.describe('page actions', () => {
  test('navigateTo goes through PlaywrightHelper.navigate', async () => {
    expect(await performed(navigateTo('/login'))).toEqual(['navigate(/login)']);
    expect(navigateTo('/login')).toBeInstanceOf(NavigateAction);
  });
});

test.describe('describe() never contains typed values', () => {
  test('text actions show the length, not the text', () => {
    expect(Form.PASSWORD_FIELD.type('hunter2').describe()).toBe('type Password Field (7 chars)');
    expect(Form.NAME_FIELD.append('abc').describe()).toBe('append Name Field (3 chars)');
  });

  test('other actions read as a sentence', () => {
    expect(Form.SAVE_BUTTON.click().describe()).toBe('click Save Button');
    expect(Form.REMEMBER_ME.uncheck().describe()).toBe('uncheck Remember Me');
    expect(Form.NAME_FIELD.press('Enter').describe()).toBe('press Enter in Name Field');
    expect(Form.COUNTRY.select('Peru').describe()).toBe('select "Peru" in Country');
    expect(navigateTo('/home').describe()).toBe('navigate to /home');
  });
});

test.describe('queries read themselves', () => {
  const context = new RecordingContext({ text: '  Welcome  ', allTexts: [' a ', 'b '], count: 3, visible: true, checked: false });

  test('each query returns its value', async () => {
    expect(await Results.TITLE.getText().read(context)).toBe('Welcome');
    expect(await Results.ROWS.allTexts().read(context)).toEqual(['a', 'b']);
    expect(await Results.ROWS.count().read(context)).toBe(3);
    expect(await Results.TITLE.isVisible().read(context)).toBe(true);
    expect(await Form.REMEMBER_ME.isChecked().read(context)).toBe(false);
    expect(await Form.SAVE_BUTTON.attribute('aria-busy').read(context)).toBe('aria-busy-value');
  });

  test('a text read of a secret-named element is masked in logs only', async () => {
    const query = Form.PASSWORD_FIELD.value();
    expect(query).toBeInstanceOf(TextQuery);
    expect(query.loggable('hunter2')).toBe('****');
    expect(Form.NAME_FIELD.value().loggable('Ada')).toBe('Ada');
  });

  test('describe names the subject and the element', () => {
    expect(Form.SAVE_BUTTON.attribute('aria-busy').describe()).toBe('read attribute "aria-busy" of Save Button');
  });
});

test.describe('VoidApp.run', () => {
  /** An action that records itself, or fails, without touching a page. */
  class ProbeAction extends Action {
    constructor(
      private readonly log: string[],
      private readonly name: string,
      private readonly fails = false
    ) {
      super();
    }
    describe(): string {
      return this.name;
    }
    async perform(): Promise<void> {
      if (this.fails) throw new Error(`${this.name} broke`);
      this.log.push(this.name);
    }
  }
  const app = new VoidApp({} as never);

  test('runs a flow in order', async () => {
    const log: string[] = [];
    await app.run(...flow(new ProbeAction(log, 'a'), new ProbeAction(log, 'b'), new ProbeAction(log, 'c')));
    expect(log).toEqual(['a', 'b', 'c']);
  });

  test('stops at the first failure and rethrows it unchanged', async () => {
    const log: string[] = [];
    await expect(app.run(new ProbeAction(log, 'a'), new ProbeAction(log, 'b', true), new ProbeAction(log, 'c'))).rejects.toThrow('b broke');
    expect(log).toEqual(['a']);
  });
});
