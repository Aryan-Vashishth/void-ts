/**
 * Unit tests for the locator registry (core/locators/registry.ts): how a page's locators.json
 * answers, and how it fails. Each test writes its own registry under a temp folder.
 * No browser and no app: run with `npm run test:unit`.
 */
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { apiTest as test, expect } from '../../fixtures/api';
import { clickable } from '../../core/elements/capabilities';
import { definePage } from '../../core/elements/definePage';
import { LocatorRegistryError, LocatorTemplateError, VoidError } from '../../core/errors';
import { LocatorRegistry } from '../../core/locators/registry';

const Page = definePage('RegistryTestPage', {
  Buttons: { SAVE: clickable(), CANCEL: clickable(), OPEN_ROW: clickable<[id: string]>() },
});

/** A registry folder holding RegistryTestPage/locators.json with `json` as its text. */
function registryWith(json: string): LocatorRegistry {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'void-registry-'));
  fs.mkdirSync(path.join(dir, 'RegistryTestPage'));
  fs.writeFileSync(path.join(dir, 'RegistryTestPage', 'locators.json'), json);
  return new LocatorRegistry(dir);
}

const VALID = JSON.stringify({
  RegistryTestPage: {
    Buttons: {
      SAVE: { TRIGGER: 'role=button name="Save"' },
      CANCEL: { TRIGGER: '' },
      OPEN_ROW: { TRIGGER: 'role=row name=/{0}/' },
    },
  },
});

test.describe('LocatorRegistry', () => {
  test('returns the value for an element role', () => {
    expect(registryWith(VALID).value(Page.Buttons.SAVE)).toBe('role=button name="Save"');
  });

  test('fills a template from the bound arguments', () => {
    expect(registryWith(VALID).value(Page.Buttons.OPEN_ROW.with('A-17'))).toBe('role=row name=/A-17/');
  });

  test('names the file when locators.json is malformed', () => {
    const registry = registryWith('{ "RegistryTestPage": ');
    const error = captureError(() => registry.value(Page.Buttons.SAVE));
    expect(error).toBeInstanceOf(LocatorRegistryError);
    expect(error).toBeInstanceOf(VoidError);
    expect(error.message).toMatch(/RegistryTestPage[\\/]locators\.json is not valid JSON/);
    expect(error.cause).toBeInstanceOf(SyntaxError);
  });

  test('does not cache a malformed file, so a fixed one is picked up', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'void-registry-'));
    const file = path.join(dir, 'RegistryTestPage', 'locators.json');
    fs.mkdirSync(path.dirname(file));
    fs.writeFileSync(file, '{');
    const registry = new LocatorRegistry(dir);
    expect(() => registry.value(Page.Buttons.SAVE)).toThrow(LocatorRegistryError);
    fs.writeFileSync(file, VALID);
    expect(registry.value(Page.Buttons.SAVE)).toBe('role=button name="Save"');
  });

  test('fails with the fix command when the file is missing', () => {
    const registry = new LocatorRegistry(fs.mkdtempSync(path.join(os.tmpdir(), 'void-registry-')));
    expect(() => registry.value(Page.Buttons.SAVE)).toThrow(/does not exist\. Run: npm run locators -- --sync RegistryTestPage/);
  });

  test('distinguishes a missing key from an empty one', () => {
    const registry = registryWith(JSON.stringify({ RegistryTestPage: { Buttons: { CANCEL: { TRIGGER: ' ' } } } }));
    expect(() => registry.value(Page.Buttons.SAVE)).toThrow(/No locator for RegistryTestPage\.Buttons\.SAVE\.TRIGGER/);
    expect(() => registry.value(Page.Buttons.CANCEL)).toThrow(/Locator RegistryTestPage\.Buttons\.CANCEL\.TRIGGER is empty/);
  });

  test('reports a template mismatch as its own error type', () => {
    const registry = registryWith(
      JSON.stringify({ RegistryTestPage: { Buttons: { OPEN_ROW: { TRIGGER: 'role=row name=/{0} {1}/' } } } })
    );
    expect(() => registry.value(Page.Buttons.OPEN_ROW.with('A-17'))).toThrow(LocatorTemplateError);
  });
});

function captureError(fn: () => unknown): Error {
  try {
    fn();
  } catch (err) {
    return err as Error;
  }
  throw new Error('expected the call to throw');
}
