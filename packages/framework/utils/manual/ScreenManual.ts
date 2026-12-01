import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { debug, info, warn } from '@void.01/advanced-logger';
import { AppContext } from '../../core/app/AppContext.cjs';
import { pageMeta } from '../../core/elements/definePage';
import type { UIElement } from '../../core/elements/UIElement';
import { VoidError } from '../../core/errors';
import type { VoidApp } from '../../core/runtime/VoidApp';
import { CalloutIds } from './CalloutIds';
import { CALLOUT_STYLE, CalloutLayout, type Box, type Callout, type CalloutTarget } from './CalloutLayout';
import { ScreenPage, type ScreenAbsence, type ScreenEntry } from './ScreenPage';

/**
 * Screen manuals (docs/decisions/0015): an annotated screenshot of one screen plus its page.md.
 * Every element of a page definition that is on the screen gets a callout: a red outline on the
 * element, a `#id` badge outside it joined by a leader line, and the element's name beside the
 * badge. page.md says what each `#id` does, from the element's `describedAs()`.
 *
 *   await new ScreenManual(app).capture(SauceLoginPage, { screen: 'sign-in', title: 'Sign in' });
 *   // -> <app>/docs/nav-map/screens/sign-in/page.md
 *   //    <app>/docs/nav-map/screens/sign-in/images/sign-in.png
 *
 * Call it in a manuals-layer spec (tests/manuals/) once the screen is in the state to document.
 * Elements that are not on the screen (not rendered, hidden, parameterized, no locator yet) are
 * listed in page.md with the reason.
 */
export class ScreenManual {
  /**
   * @param screensDir where screens are written; by default the current app's
   *   docs/nav-map/screens/, inside the nav map that links them
   */
  constructor(
    private readonly app: VoidApp,
    private readonly screensDir: string = AppContext.current().screensDir
  ) {}

  /** Calls out the page definition's on-screen elements, screenshots, writes page.md. */
  async capture(pageDefinition: object, options: CaptureOptions): Promise<CapturedScreen> {
    const meta = pageMeta(pageDefinition);
    if (!meta) throw new ScreenManualError('capture() needs a page made by definePage()');
    if (!SCREEN_NAME.test(options.screen)) throw new ScreenManualError(`screen name "${options.screen}" must be kebab-case`);

    const ids = CalloutIds.assign(meta.elements.map((e) => e.path));
    const { targets, entries, absent } = await this.locateAll(meta.elements, ids);
    if (!entries.length) warn.log(`[manual] ${options.screen}: no element of ${meta.name} is on screen; the screenshot has no callouts`);

    const screenDir = path.join(this.screensDir, options.screen);
    const image = path.join(screenDir, ScreenPage.IMAGES_DIR, `${options.screen}.png`);
    fs.mkdirSync(path.dirname(image), { recursive: true });

    const callouts = new CalloutLayout(await this.pageSize(), targets).place();
    const overlay = new CalloutOverlay(this.app.page);
    await overlay.show(callouts);
    try {
      if (options.region) await options.region.screenshot({ path: image });
      else await this.app.page.screenshot({ path: image, fullPage: true });
    } finally {
      await overlay.remove();
    }

    const page = new ScreenPage(options.title ?? meta.name, path.basename(image), entries, absent, {
      date: new Date().toISOString().slice(0, 10),
      environment: process.env.TEST_ENV ?? 'unknown',
      route: routeOf(this.app.page.url()),
    });
    const pageFile = path.join(screenDir, ScreenPage.FILE_NAME);
    fs.writeFileSync(pageFile, page.render());
    info.success(`[manual] ${options.screen}`, { callouts: entries.length, absent: absent.length, page: pageFile });
    return { image, page: pageFile, entries, absent };
  }

  /** Each element on screen becomes a callout target; every other one is recorded with its reason. */
  private async locateAll(
    elements: readonly UIElement<any>[],
    ids: ReadonlyMap<string, string>
  ): Promise<{ targets: CalloutTarget[]; entries: ScreenEntry[]; absent: ScreenAbsence[] }> {
    const targets: CalloutTarget[] = [];
    const entries: ScreenEntry[] = [];
    const absent: ScreenAbsence[] = [];
    for (const element of elements) {
      const found = await this.find(element);
      if ('reason' in found) {
        debug.log(`[manual] ${element.key}: ${found.reason}`);
        absent.push({ key: element.key, reason: found.reason });
        continue;
      }
      const id = ids.get(element.path)!;
      debug.log(`[manual] #${id}: ${element.key}`, { x: found.box.x, y: found.box.y });
      targets.push({ id, label: element.displayText, box: found.box });
      entries.push({
        id,
        name: element.displayText,
        key: element.key,
        kind: element.capability,
        description: element.description,
        matches: found.matches > 1 ? found.matches : undefined,
      });
    }
    return { targets, entries, absent };
  }

  /** Where the element is on the page (document coordinates), or why it gets no callout. */
  private async find(element: UIElement<any>): Promise<Found | { reason: string }> {
    let locator: Locator;
    try {
      locator = this.app.locate(element);
    } catch (err) {
      // A parameterized element (no arguments to fill its template) or a key with no value yet
      // is a normal state for documentation, recorded in page.md. Anything else is a bug.
      if (!(err instanceof VoidError)) throw err;
      return { reason: firstLine(err) };
    }
    const matches = await locator.count();
    if (!matches) return { reason: 'not rendered on this screen' };
    const box = await locator.first().boundingBox();
    if (!box) return { reason: 'present but hidden' };
    const scroll = await this.app.page.evaluate(() => ({ x: window.scrollX, y: window.scrollY }));
    return { matches, box: { x: box.x + scroll.x, y: box.y + scroll.y, width: box.width, height: box.height } };
  }

  /** True while callouts are drawn on the page; capture() always removes them before returning. */
  isOverlayShown(): Promise<boolean> {
    return new CalloutOverlay(this.app.page).isShown();
  }

  private pageSize(): Promise<{ width: number; height: number }> {
    return this.app.page.evaluate(() => ({ width: document.documentElement.scrollWidth, height: document.documentElement.scrollHeight }));
  }
}

export interface CaptureOptions {
  /** Folder and image name for the screen, kebab-case: "sign-in", "order-details". */
  screen: string;
  /** Heading of page.md; defaults to the page definition's name. */
  title?: string;
  /** Screenshot only this region (a dialog, a form) instead of the full page. */
  region?: Locator;
}

export interface CapturedScreen {
  image: string;
  page: string;
  entries: readonly ScreenEntry[];
  absent: readonly ScreenAbsence[];
}

export class ScreenManualError extends VoidError {
  constructor(message: string) {
    super(`ScreenManual: ${message}`);
  }
}

const SCREEN_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

interface Found {
  matches: number;
  box: Box;
}

/**
 * The callouts drawn on the page for the screenshot, in one container removed afterwards so the
 * page is left as it was. Draws exactly what CalloutLayout placed.
 */
class CalloutOverlay {
  private static readonly CONTAINER_ID = '__void_screen_manual__';
  private static readonly OUTLINE_COLOR = '#e8402a';
  private static readonly BADGE_COLOR = '#0b6fe8';

  constructor(private readonly page: Page) {}

  async show(callouts: readonly Callout[]): Promise<void> {
    await this.page.evaluate(
      ({ callouts, id, outline, badge, style }) => {
        const container = document.createElement('div');
        container.id = id;
        container.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
        const add = (css: string, text = ''): void => {
          const el = document.createElement('div');
          el.style.cssText = `position:absolute;box-sizing:border-box;${css}`;
          el.textContent = text;
          container.append(el);
        };
        for (const c of callouts) {
          const b = c.target.box;
          add(`left:${b.x - 3}px;top:${b.y - 3}px;width:${b.width + 6}px;height:${b.height + 6}px;border:2px solid ${outline};`);
          const line = { left: Math.min(c.line.x1, c.line.x2), top: Math.min(c.line.y1, c.line.y2) };
          const vertical = c.line.x1 === c.line.x2;
          add(
            vertical
              ? `left:${line.left - 1}px;top:${line.top}px;width:2px;height:${Math.abs(c.line.y2 - c.line.y1)}px;background:${badge};`
              : `left:${line.left}px;top:${line.top - 1}px;width:${Math.abs(c.line.x2 - c.line.x1)}px;height:2px;background:${badge};`
          );
          add(
            `left:${c.badge.x}px;top:${c.badge.y}px;width:${c.badge.width}px;height:${style.badgeHeight}px;border-radius:${style.badgeHeight / 2}px;background:${badge};color:#fff;font:bold 13px/${style.badgeHeight}px sans-serif;text-align:center;box-shadow:0 2px 4px rgba(0,0,0,.35);`,
            `#${c.target.id}`
          );
          add(
            `left:${c.labelBox.x}px;top:${c.labelBox.y}px;min-width:${c.labelBox.width}px;height:${style.labelHeight}px;font:14px/${style.labelHeight}px sans-serif;color:#111;text-align:center;white-space:nowrap;background:#fff;padding:0 4px;border-radius:3px;box-shadow:0 1px 2px rgba(0,0,0,.25);`,
            c.target.label
          );
        }
        document.body.append(container);
      },
      { callouts: [...callouts], id: CalloutOverlay.CONTAINER_ID, outline: CalloutOverlay.OUTLINE_COLOR, badge: CalloutOverlay.BADGE_COLOR, style: CALLOUT_STYLE }
    );
  }

  async remove(): Promise<void> {
    await this.page.evaluate((id) => document.getElementById(id)?.remove(), CalloutOverlay.CONTAINER_ID);
  }

  isShown(): Promise<boolean> {
    return this.page.evaluate((id) => document.getElementById(id) !== null, CalloutOverlay.CONTAINER_ID);
  }
}

function routeOf(url: string): string {
  const parsed = new URL(url);
  return parsed.pathname + parsed.search;
}

function firstLine(err: unknown): string {
  return (err as Error).message.split('\n')[0];
}
