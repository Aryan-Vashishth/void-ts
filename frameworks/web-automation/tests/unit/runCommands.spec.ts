/**
 * Unit tests for the verified run-commands registry (utils/commands/RunCommandRegistry.ts):
 * how records replace and drop each other, and how run-commands.md reads. Verification itself
 * runs real commands and is exercised by `npm run commands -w apps/saucedemo`.
 * Run with `npm run test:unit`.
 */
import { apiTest as test, expect } from '../../fixtures/api';
import { RunCommandRegistry, type CommandRecord } from '../../utils/commands/RunCommandRegistry';

const testRecord = (title: string, overrides: Partial<CommandRecord> = {}): CommandRecord => ({
  scope: 'test',
  file: 'tests/ui/shop.spec.ts',
  titlePath: ['Shop', title],
  project: 'ui',
  command: `npm run test:fast -w apps/shop -- tests/ui/shop.spec.ts:10 --project=ui --retries=0`,
  verified: '2026-12-01',
  environment: 'dev',
  seconds: 4.2,
  ...overrides,
});

const specRecord: CommandRecord = {
  scope: 'spec',
  file: 'tests/ui/shop.spec.ts',
  titlePath: [],
  project: '',
  command: 'npm run test:fast -w apps/shop -- tests/ui/shop.spec.ts --retries=0',
  verified: '2026-12-01',
  environment: 'dev',
  seconds: 12,
};

test.describe('RunCommandRegistry', () => {
  test('a re-verified test replaces its old record', () => {
    const registry = new RunCommandRegistry('shop');
    registry.record(testRecord('signs in', { verified: '2026-11-01' }));
    registry.record(testRecord('signs in', { verified: '2026-12-01' }));
    expect(registry.all.map((r) => r.verified)).toEqual(['2026-12-01']);
  });

  test('a test whose command failed is dropped', () => {
    const registry = new RunCommandRegistry('shop', [testRecord('signs in'), testRecord('logs out')]);
    registry.forget(testRecord('signs in'));
    expect(registry.all.map((r) => r.titlePath[1])).toEqual(['logs out']);
  });

  test('the same test in two projects is two records', () => {
    const registry = new RunCommandRegistry('shop');
    registry.record(testRecord('signs in', { project: 'ui:user' }));
    registry.record(testRecord('signs in', { project: 'ui:admin' }));
    expect(registry.all).toHaveLength(2);
  });

  test('round-trips through JSON', () => {
    const registry = new RunCommandRegistry('shop', [testRecord('signs in'), specRecord]);
    expect(RunCommandRegistry.fromJson('shop', registry.toJson()).all).toEqual(JSON.parse(registry.toJson()).records);
  });

  test('renders an index, then per spec the whole-file command first and each test as a copy-paste block', () => {
    const md = new RunCommandRegistry('shop', [testRecord('signs in'), specRecord]).render();
    expect(md).toContain('# Run commands: shop');
    expect(md).toContain('## Index\n\n| Spec | Test | Project | Verified |');
    expect(md).toContain('| [`tests/ui/shop.spec.ts`](#testsuishopspects) | _whole file_ | all | 2026-12-01 |');
    expect(md).toContain('| [`tests/ui/shop.spec.ts`](#testsuishopspects) | Shop › signs in | ui | 2026-12-01 |');
    expect(md.indexOf('### Whole file')).toBeLessThan(md.indexOf('### Shop › signs in'));
    expect(md).toContain('### Shop › signs in\n\nRuns only this test, in project `ui`, from `tests/ui/shop.spec.ts`.\n\n```bash\nnpm run test:fast -w apps/shop -- tests/ui/shop.spec.ts:10 --project=ui --retries=0\n```\n\nVerified 2026-12-01 on `dev` in 4.2s.');
  });
});
