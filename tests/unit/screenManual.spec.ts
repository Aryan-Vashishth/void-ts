/**
 * Unit tests for screen manuals' written half (utils/manual/ScreenLegend.ts) and for element
 * descriptions (`describedAs`), which the legend reads. The screenshot half needs a browser and
 * is exercised by tests/examples/saucedemo-manual.spec.ts. Run with `npm run test:unit`.
 */
import { test, expect } from '../../fixtures/pageFixtures';
import { ClickableElement, clickable, typeable } from '../../core/elements/capabilities';
import { definePage } from '../../core/elements/definePage';
import { ScreenLegend } from '../../utils/manual/ScreenLegend';

const CAPTURED = { date: '2026-11-30', environment: 'dev', route: '/login' };

test.describe('ScreenLegend', () => {
  test('renders the image, the capture context and one row per number', () => {
    const legend = new ScreenLegend(
      'Sign in',
      'sign-in.png',
      [
        { number: 1, name: 'Username Field', key: 'P.USERNAME_FIELD', kind: 'Typeable', description: 'The account name' },
        { number: 2, name: 'Item Names', key: 'P.ITEM_NAMES', kind: 'Listable', description: 'Product names', matches: 6 },
      ],
      [],
      CAPTURED
    ).render();

    expect(legend).toContain('# Screen: Sign in\n\n![Sign in](sign-in.png)');
    expect(legend).toContain('Captured 2026-11-30 on `dev` at `/login`.');
    expect(legend).toContain('| 1 | Username Field | Typeable | The account name |');
    expect(legend).toContain('| 2 | Item Names (6 matches) | Listable | Product names |');
    expect(legend).not.toContain('Not on this screen');
  });

  test('asks for a description instead of leaving the cell empty', () => {
    const legend = new ScreenLegend('X', 'x.png', [{ number: 1, name: 'Save', key: 'P.SAVE', kind: 'Clickable', description: '' }], [], CAPTURED).render();
    expect(legend).toContain('| 1 | Save | Clickable | _not described: add `.describedAs(...)`');
  });

  test('lists absent elements with their reason', () => {
    const legend = new ScreenLegend('X', 'x.png', [], [{ key: 'P.ERROR_BANNER', reason: 'not rendered on this screen' }], CAPTURED).render();
    expect(legend).toContain('**Not on this screen:**\n\n- `P.ERROR_BANNER`: not rendered on this screen');
  });

  test('escapes table syntax inside a description', () => {
    const legend = new ScreenLegend('X', 'x.png', [{ number: 1, name: 'A|B', key: 'P.A', kind: 'ReadOnly', description: 'one\ntwo | three' }], [], CAPTURED).render();
    expect(legend).toContain('| 1 | A\\|B | ReadOnly | one two \\| three |');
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
