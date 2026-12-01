/**
 * Unit tests for the locator layer: ARIA snapshot parsing, the locator value grammar and
 * template formatting. No browser and no app: run with --project=unit.
 */
import { apiTest as test, expect } from '../../fixtures/api';
import { parseAriaSnapshot, walkAria } from '../../core/locators/ariaTree';
import { formatTemplate, parseLocator, toLocator } from '../../core/locators/strategy';
import { PropertiesFile, PropertyLine, serializeProperties } from '../../core/locators/properties';
import { maskSecrets, secretEnvValues } from '../../core/locators/maskSecrets';

// Shape taken from a real snapshot of a login page plus a menu and an error state.
const SNAPSHOT = `- text: Swag Labs
- main:
  - form "Login":
    - textbox "Username"
    - textbox "Password"
    - button "Login"
  - heading "Accepted usernames are:" [level=4]
  - alert:
    - button "Dismiss error"
    - text: "Epic sadface: Username is required"
  - checkbox "Remember me" [checked]
  - 'heading "Step 2: Review" [level=2]'
- navigation:
  - link "About":
    - /url: https://example.com/about
  - button "Logout"`;

test.describe('parseAriaSnapshot', () => {
  const roots = parseAriaSnapshot(SNAPSHOT);
  const all = [...walkAria(roots)];
  const find = (role: string, name?: string) => all.find((n) => n.role === role && (name === undefined || n.name === name));

  test('builds the tree from indentation', () => {
    const form = find('form', 'Login')!;
    expect(form.children.map((c) => `${c.role}:${c.name}`)).toEqual(['textbox:Username', 'textbox:Password', 'button:Login']);
    expect(form.parent?.role).toBe('main');
  });

  test('reads attributes, inline text and properties', () => {
    expect(find('heading', 'Accepted usernames are:')!.attrs).toEqual({ level: '4' });
    expect(find('checkbox', 'Remember me')!.attrs).toEqual({ checked: true });
    expect(find('link', 'About')!.props).toEqual({ url: 'https://example.com/about' });
    const alert = find('alert')!;
    expect(alert.name).toBeUndefined();
    expect(alert.children.find((c) => c.role === 'text')!.text).toBe('Epic sadface: Username is required');
  });

  test('unquotes keys YAML had to quote', () => {
    expect(find('heading', 'Step 2: Review')!.attrs).toEqual({ level: '2' });
  });
});

test.describe('parseLocator', () => {
  test('infers each strategy from its prefix', () => {
    expect(parseLocator('role=button name="Log in"')).toEqual([{ strategy: 'ROLE', value: 'button', match: 'Log in', exact: true }]);
    expect(parseLocator('role=alert')).toEqual([{ strategy: 'ROLE', value: 'alert', match: undefined, exact: undefined }]);
    expect(parseLocator('label=Password')[0]).toMatchObject({ strategy: 'LABEL', match: 'Password' });
    expect(parseLocator('placeholder="Search"')[0]).toMatchObject({ strategy: 'PLACEHOLDER', match: 'Search', exact: true });
    expect(parseLocator('testid=submit')).toEqual([{ strategy: 'TESTID', value: 'submit' }]);
    expect(parseLocator("//div[@id='x']")).toEqual([{ strategy: 'XPATH', value: "//div[@id='x']" }]);
    expect(parseLocator('[data-test="title"]')).toEqual([{ strategy: 'CSS', value: '[data-test="title"]' }]);
  });

  test('treats /regex/flags as a regex', () => {
    const [step] = parseLocator('role=link name=/^help/i');
    expect(step.match).toEqual(/^help/i);
  });

  test('chains steps with >>', () => {
    expect(parseLocator('role=form name="Login" >> label="Email"').map((s) => s.strategy)).toEqual(['ROLE', 'LABEL']);
  });

  test('rejects a malformed role locator instead of guessing', () => {
    expect(() => parseLocator('role=Button name="x"')).toThrow(/bad role locator/);
    expect(() => parseLocator('  ')).toThrow(/empty/);
  });

  test('rejects a mistyped prefix instead of treating it as CSS', () => {
    expect(() => parseLocator('testId=submit')).toThrow(/unknown locator prefix "testId="/);
    expect(() => parseLocator('lable="Email"')).toThrow(/unknown locator prefix "lable="/);
    expect(() => parseLocator('role=dialog >> tesid=save')).toThrow(/unknown locator prefix "tesid="/);
    // Real CSS with = inside brackets, and CSS that merely contains a word, still pass.
    expect(parseLocator('input[name=q]')).toEqual([{ strategy: 'CSS', value: 'input[name=q]' }]);
    expect(parseLocator('#login.primary')).toEqual([{ strategy: 'CSS', value: '#login.primary' }]);
  });
});

test.describe('toLocator', () => {
  /** Stands in for a Page or Locator: records each Playwright call and scopes the next one. */
  class RecordingScope {
    constructor(readonly calls: string[] = []) {}
    private record(call: string): RecordingScope {
      return new RecordingScope([...this.calls, call]);
    }
    getByRole(role: string, options: object) {
      return this.record(`getByRole(${role}, ${JSON.stringify(options)})`);
    }
    getByLabel(text: string | RegExp, options: object) {
      return this.record(`getByLabel(${String(text)}, ${JSON.stringify(options)})`);
    }
    getByPlaceholder(text: string | RegExp, options: object) {
      return this.record(`getByPlaceholder(${String(text)}, ${JSON.stringify(options)})`);
    }
    getByText(text: string | RegExp, options: object) {
      return this.record(`getByText(${String(text)}, ${JSON.stringify(options)})`);
    }
    getByTestId(id: string) {
      return this.record(`getByTestId(${id})`);
    }
    locator(selector: string) {
      return this.record(`locator(${selector})`);
    }
  }
  const build = (value: string) => (toLocator(new RecordingScope() as never, parseLocator(value)) as unknown as RecordingScope).calls;

  test('each strategy builds its own Playwright call', () => {
    expect(build('role=button name="Save"')).toEqual(['getByRole(button, {"name":"Save","exact":true})']);
    expect(build('role=alert')).toEqual(['getByRole(alert, {})']);
    expect(build('label="Email"')).toEqual(['getByLabel(Email, {"exact":true})']);
    expect(build('placeholder=Search')).toEqual(['getByPlaceholder(Search, {})']);
    expect(build('text=/^Welcome/i')).toEqual(['getByText(/^Welcome/i, {})']);
    expect(build('testid="save-btn"')).toEqual(['getByTestId(save-btn)']);
    expect(build("xpath=//li[1]")).toEqual(['locator(xpath=//li[1])']);
    expect(build("//li[1]")).toEqual(['locator(xpath=//li[1])']);
    expect(build('css=#save')).toEqual(['locator(#save)']);
    expect(build('#save')).toEqual(['locator(#save)']);
  });

  test('chained steps scope each call inside the previous one', () => {
    expect(build('role=dialog name="Edit user" >> label="Email"')).toEqual([
      'getByRole(dialog, {"name":"Edit user","exact":true})',
      'getByLabel(Email, {"exact":true})',
    ]);
  });
});

test.describe('formatTemplate', () => {
  test('fills placeholders in order', () => {
    expect(formatTemplate('[data-test="add-{0}-{1}"]', ['a', 2], 'K')).toBe('[data-test="add-a-2"]');
  });

  test('fails loudly when arguments and placeholders disagree', () => {
    expect(() => formatTemplate('[x="{0}"]', [], 'Page.EL.TRIGGER')).toThrow(/Page\.EL\.TRIGGER: locator uses \{0\}/);
    expect(() => formatTemplate('[x]', ['extra'], 'Page.EL.TRIGGER')).toThrow(/1 argument\(s\) given but the locator has 0/);
  });
});

test.describe('PropertiesFile', () => {
  test('the key ends at the first =, values keep theirs', () => {
    const file = PropertiesFile.parse('# comment\nA.B.TRIGGER=role=button name="x=y"\nEMPTY.TEXT=\n');
    expect(file.keys()).toEqual(['A.B.TRIGGER', 'EMPTY.TEXT']);
    expect(file.get('A.B.TRIGGER')).toBe('role=button name="x=y"');
    expect(file.get('EMPTY.TEXT')).toBe('');
    expect(file.get('MISSING.TEXT')).toBeUndefined();
  });

  test('keeps the comment block directly above a key, drops header and section markers', () => {
    const text = [
      '# Page: locators',
      '# Generated header line',
      '',
      '# --- Form ---',
      '# Two submit buttons exist; this is the one in the footer.',
      '# Ask dev for a test id (TICKET-12).',
      'Form.SAVE.TRIGGER=role=button name="Save"',
      '# detached: a blank line follows',
      '',
      'Form.CANCEL.TRIGGER=role=button name="Cancel"',
    ].join('\n');
    const file = PropertiesFile.parse(text);
    expect(file.commentsFor('Form.SAVE.TRIGGER')).toEqual([
      '# Two submit buttons exist; this is the one in the footer.',
      '# Ask dev for a test id (TICKET-12).',
    ]);
    expect(file.commentsFor('Form.CANCEL.TRIGGER')).toEqual([]);
  });

  test('a comment survives a parse and re-serialize round trip', () => {
    const written = serializeProperties(
      ['Page: locators'],
      [{ title: 'Form', lines: [new PropertyLine('Form.SAVE.TRIGGER', 'role=button name="Save"', ['# footer button'])] }]
    );
    expect(written).toBe('# Page: locators\n\n# --- Form ---\n# footer button\nForm.SAVE.TRIGGER=role=button name="Save"\n');
    expect(PropertiesFile.parse(written).commentsFor('Form.SAVE.TRIGGER')).toEqual(['# footer button']);
  });
});

test.describe('maskSecrets', () => {
  test('masks a password value as written raw and as YAML-escaped', () => {
    // Secret: pa"ss\word. In a quoted YAML string it appears as pa\"ss\\word.
    const secret = 'pa"ss\\word';
    const yaml = `- textbox "Password": ${secret}\n- text: "pa\\"ss\\\\word"`;
    expect(maskSecrets(yaml, [secret])).toBe('- textbox "Password": ****\n- text: "****"');
  });

  test('masks the longest secret first so no tail of it survives', () => {
    expect(maskSecrets('- textbox: hunter2-extra', ['hunter2', 'hunter2-extra'])).toBe('- textbox: ****');
  });

  test('ignores empty secrets', () => {
    expect(maskSecrets('- button "Login"', [''])).toBe('- button "Login"');
  });

  test('picks secret-named env vars of 4+ chars only', () => {
    const env = { PERSONA_PASSWORD: 'longenough', API_KEY: 'abc', DEBUG: 'verbose', CLIENT_SECRET: 's3cr3t' };
    expect(secretEnvValues(env).sort()).toEqual(['longenough', 's3cr3t']);
  });
});
