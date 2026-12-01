/**
 * Unit tests for screen manuals' browser-free parts: page.md rendering (ScreenPage), callout ids
 * (CalloutIds), callout placement (CalloutLayout), and element descriptions (`describedAs`). The
 * screenshot itself needs a browser and is exercised by apps/saucedemo/tests/manuals/.
 * Run with `npm run test:unit`.
 */
import { apiTest as test, expect } from '../../fixtures/api';
import { ClickableElement, clickable, typeable } from '../../core/elements/capabilities';
import { definePage } from '../../core/elements/definePage';
import { CalloutIds } from '../../utils/manual/CalloutIds';
import { CALLOUT_STYLE, CalloutLayout, type CalloutTarget } from '../../utils/manual/CalloutLayout';
import { ScreenPage } from '../../utils/manual/ScreenPage';

const CAPTURED = { date: '2026-11-30', environment: 'dev', route: '/login' };

test.describe('ScreenPage', () => {
  test('renders the image from images/, the capture context and one row per #id', () => {
    const page = new ScreenPage(
      'Sign in',
      'sign-in.png',
      [
        { id: 'username-field', name: 'Username Field', key: 'P.USERNAME_FIELD', kind: 'Typeable', description: 'The account name' },
        { id: 'item-names', name: 'Item Names', key: 'P.ITEM_NAMES', kind: 'Listable', description: 'Product names', matches: 6 },
      ],
      [],
      CAPTURED
    ).render();

    expect(page).toContain('# Screen: Sign in\n\n![Sign in](images/sign-in.png)');
    expect(page).toContain('Captured 2026-11-30 on `dev` at `/login`.');
    expect(page).toContain('| `#username-field` | Username Field | Typeable | The account name |');
    expect(page).toContain('| `#item-names` | Item Names (6 matches) | Listable | Product names |');
    expect(page).not.toContain('Not on this screen');
  });

  test('flags a missing description instead of leaving the cell empty', () => {
    const page = new ScreenPage('X', 'x.png', [{ id: 'save', name: 'Save', key: 'P.SAVE', kind: 'Clickable', description: '' }], [], CAPTURED).render();
    expect(page).toContain('| `#save` | Save | Clickable | **MISSING**: add `.describedAs(...)`');
  });

  test('lists absent elements with their reason', () => {
    const page = new ScreenPage('X', 'x.png', [], [{ key: 'P.ERROR_BANNER', reason: 'not rendered on this screen' }], CAPTURED).render();
    expect(page).toContain('## Not on this screen\n\n- `P.ERROR_BANNER`: not rendered on this screen');
  });

  test('escapes table syntax inside a description', () => {
    const page = new ScreenPage('X', 'x.png', [{ id: 'a', name: 'A|B', key: 'P.A', kind: 'ReadOnly', description: 'one\ntwo | three' }], [], CAPTURED).render();
    expect(page).toContain('| `#a` | A\\|B | ReadOnly | one two \\| three |');
  });
});

test.describe('CalloutIds', () => {
  test('uses the element name in kebab-case when it is unique', () => {
    const ids = CalloutIds.assign(['LoginForm.Buttons.LOGIN_BUTTON', 'LoginForm.Credentials.USERNAME_FIELD']);
    expect([...ids.values()]).toEqual(['login-button', 'username-field']);
  });

  test('qualifies shared names with as many groups as it takes', () => {
    const ids = CalloutIds.assign(['Header.Buttons.SAVE', 'Footer.Buttons.SAVE', 'Footer.Links.HELP']);
    expect(Object.fromEntries(ids)).toEqual({
      'Header.Buttons.SAVE': 'header-buttons-save',
      'Footer.Buttons.SAVE': 'footer-buttons-save',
      'Footer.Links.HELP': 'help',
    });
  });

  test('is stable: the same paths always give the same ids', () => {
    const paths = ['A.SAVE', 'B.SAVE', 'C.OPEN'];
    expect(CalloutIds.assign(paths)).toEqual(CalloutIds.assign(paths));
  });
});

test.describe('CalloutLayout', () => {
  const page = { width: 1280, height: 720 };
  const target = (id: string, x: number, y: number): CalloutTarget => ({ id, label: id, box: { x, y, width: 200, height: 40 } });

  test('puts a callout above its element, joined by a vertical leader line', () => {
    const [callout] = new CalloutLayout(page, [target('save', 500, 300)]).place();
    expect(callout.side).toBe('above');
    expect(callout.badge.y + callout.badge.height).toBe(300 - CALLOUT_STYLE.lineLength);
    expect(callout.line).toEqual({ x1: 600, y1: 300, x2: 600, y2: callout.badge.y + callout.badge.height });
  });

  test('goes below when there is no room above', () => {
    const [callout] = new CalloutLayout(page, [target('logo', 500, 10)]).place();
    expect(callout.side).toBe('below');
  });

  test('never covers another element: a stacked field takes the next free side', () => {
    const [first, second] = new CalloutLayout(page, [target('username', 500, 200), target('password', 500, 250)]).place();
    expect(first.side).toBe('above');
    expect(second.side).not.toBe('above'); // above would sit on the username field
  });

  test('keeps badges on the page', () => {
    const [callout] = new CalloutLayout(page, [target('menu', 0, 300)]).place();
    expect(callout.badge.x).toBeGreaterThanOrEqual(CALLOUT_STYLE.margin);
  });
});

test.describe('describedAs', () => {
  test('returns a described copy of the same capability, leaving the original alone', () => {
    const plain = clickable();
    const described = plain.describedAs('Saves the form');
    expect(described).not.toBe(plain);
    expect(described.description).toBe('Saves the form');
    expect(plain.description).toBe('');
    expect(described).toBeInstanceOf(ClickableElement);
  });

  test('survives definePage and a later with()', () => {
    const Page = definePage('DescribedTestPage', {
      Rows: { OPEN_ROW: clickable<[id: string]>().describedAs('Opens the row') },
      Form: { NAME: typeable().describedAs('The display name') },
    });
    expect(Page.Form.NAME.description).toBe('The display name');
    expect(Page.Form.NAME.key).toBe('DescribedTestPage.Form.NAME');
    expect(Page.Rows.OPEN_ROW.with('A-17').description).toBe('Opens the row');
  });
});
