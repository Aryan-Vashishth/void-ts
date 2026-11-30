import { type Locator } from '@playwright/test';
import { debug, info, warn, error } from '@void.01/advanced-logger';

/**
 * Condition-based waits for async UI: loading overlays, modals, toasts. Never a fixed sleep.
 * Every helper takes the locator from the caller (scoped to its dialog when there is one),
 * so nothing here hard-codes an app's markup.
 */

/**
 * Waits for `locator` (a loading overlay or spinner) to be hidden continuously for `stableMs`,
 * not just hidden on a single observation, so a loader that hides and reappears between
 * chained requests isn't mistaken for done.
 *
 * Call this AFTER an action known to trigger a loader (a tab switch, a save), never as a guard
 * right before one: if the loader hasn't appeared yet, a pre-wait resolves immediately and the
 * loader then intercepts the real action. For that case give the action a generous timeout and
 * let Playwright's own retry ride it out.
 *
 * Two phases, because an absent loader and a not-yet-mounted one look identical at the first
 * check. Phase 1 waits up to `appearanceGraceMs` (default `stableMs`) for the loader to be seen
 * once; if it never is, this returns immediately. Phase 2's stability wait starts only after
 * that, so "stable hidden" always means "it appeared and went away". Both phases share one
 * `timeoutMs` deadline, and the whole wait throws (or returns, with throwOnTimeout false) when
 * it runs out rather than looping forever on a flickering loader.
 */
export async function waitForLoaderToClear(
  locator: Locator,
  opts: { timeoutMs?: number; stableMs?: number; throwOnTimeout?: boolean; appearanceGraceMs?: number } = {}
): Promise<void> {
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const stableMs = opts.stableMs ?? 2_000;
  const throwOnTimeout = opts.throwOnTimeout ?? true;
  const appearanceGraceMs = opts.appearanceGraceMs ?? stableMs;

  const deadline = Date.now() + timeoutMs;

  const appeared = await locator
    .waitFor({ state: 'visible', timeout: Math.min(appearanceGraceMs, timeoutMs) })
    .then(() => true)
    .catch(() => false);
  if (!appeared) {
    debug.wait('Loader never appeared, nothing to wait out', { locator: locator.toString() });
    return;
  }
  const startedAt = Date.now();
  info.wait('Waiting for loader to clear', { timeoutMs, stableMs });
  debug.wait(locator.toString());

  let stableSince: number | null = null;
  while (true) {
    const now = Date.now();
    if (now >= deadline) {
      const message = `loader did not stay hidden for ${stableMs}ms within ${timeoutMs}ms`;
      if (throwOnTimeout) {
        error.timeout('Loader', { message, locator: locator.toString() });
        throw new Error(message);
      }
      warn.timeout('Loader still showing, continuing', { timeoutMs });
      return;
    }
    const hidden = await locator
      .waitFor({ state: 'hidden', timeout: Math.min(300, deadline - now) })
      .then(() => true)
      .catch(() => false);
    if (hidden) {
      if (stableSince === null) stableSince = Date.now();
      if (Date.now() - stableSince >= stableMs) {
        info.resolved('Loader cleared', { ms: Date.now() - startedAt });
        return;
      }
    } else {
      stableSince = null;
    }
  }
}

/**
 * Waits for `locator` (a modal, a panel, an overlay) to become hidden or detached. A named,
 * reusable entry point over Playwright's own waitFor, so specs don't repeat the call inline.
 */
export async function waitForLocatorToDisappear(locator: Locator, timeoutMs = 10_000): Promise<void> {
  debug.wait('Waiting to disappear', { locator: locator.toString(), timeoutMs });
  await locator.waitFor({ state: 'hidden', timeout: timeoutMs });
}

/**
 * Waits for a toast/snackbar matching `locator` to show text containing `opts.expectedText`,
 * returning the matched element. Throws immediately, naming the text found, if a matching
 * element instead contains any of `opts.errorTexts`, so an app-side failure surfaces as a
 * specific error instead of a generic timeout.
 */
export async function waitForMessage(
  locator: Locator,
  opts: { expectedText: string; errorTexts?: string[]; timeoutMs?: number }
): Promise<Locator> {
  const timeoutMs = opts.timeoutMs ?? 10_000;
  const errorTexts = opts.errorTexts ?? [];
  const deadline = Date.now() + timeoutMs;
  info.wait('Waiting for message', { expected: opts.expectedText, timeoutMs });

  while (true) {
    for (const candidate of await locator.all()) {
      const text = (await candidate.textContent().catch(() => null))?.trim();
      if (!text) continue;
      if (!(await candidate.isVisible().catch(() => false))) continue;
      if (errorTexts.some((err) => text.includes(err))) {
        error.failed('App showed an error message', { expected: opts.expectedText, found: text });
        throw new Error(`expected message "${opts.expectedText}" but found error text: "${text}"`);
      }
      if (text.includes(opts.expectedText)) {
        info.result('Message shown', { text });
        return candidate;
      }
    }
    if (Date.now() >= deadline) {
      error.timeout('Message', { expected: opts.expectedText, timeoutMs });
      throw new Error(`neither "${opts.expectedText}" nor any known error message appeared within ${timeoutMs}ms`);
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
}
