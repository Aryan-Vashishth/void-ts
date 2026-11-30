import { expect } from '@playwright/test';
import { error } from '@void.01/advanced-logger';

/**
 * Runs cleanup without letting its own failure replace the error already in flight: a
 * failure is recorded as a soft assertion (the test still fails, with this label) instead
 * of being thrown from a `finally`.
 */
export async function safely(label: string, fn: () => Promise<void>): Promise<void> {
  try {
    await fn();
  } catch (e) {
    error.failed(`Cleanup: ${label}`, { message: (e as Error).message });
    expect.soft(null, `${label} failed: ${(e as Error).message}`).not.toBeNull();
  }
}
