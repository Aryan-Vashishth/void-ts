import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Locator, Page } from '@playwright/test';
import { debug, info, warn } from '@void.01/advanced-logger';
import { pageMeta } from '../../core/elements/definePage';
import type { UIElement } from '../../core/elements/UIElement';
import { VoidError } from '../../core/errors';
import type { VoidApp } from '../../core/runtime/VoidApp';
import { ScreenLegend, type LegendAbsence, type LegendEntry } from './ScreenLegend';

/**
 * Screen manuals: an annotated screenshot of one screen, every element of a page definition
 * that is on it marked with a numbered badge, plus a legend (ScreenLegend) saying what each
 * number does. Like a product manual, but generated from the page definitions, so it is
 * regenerated rather than maintained (docs/decisions/0015-screen-manuals.md).
 *
 *   const manual = new ScreenManual(app);
 *   await manual.capture(SauceLoginPage, { screen: 'login', title: 'Sign in' });
 *   // -> docs/nav-map/screens/login.png and docs/nav-map/screens/login.md
 *
 * Call it in a spec once the screen is in the state to document. Elements of the definition
 * that are not on screen (hidden, not rendered, parameterized, no locator yet) are listed in the
 * legend as absent, with the reason. Link the legend from the area's nav sub-map.
 */
export class ScreenManual {
  /** Where screens are written by default: beside the nav map that links them. */
  static readonly DEFAULT_DIR = path.resolve(__dirname, '..', '..', 'docs', 'nav-map', 'screens');

  constructor(
    private readonly app: VoidApp,
    private readonly outDir: string = ScreenManual.DEFAULT_DIR
  ) {}

  /** Numbers the page definition's on-screen elements, screenshots, writes the legend. */
  async capture(pageDefinition: object, options: CaptureOptions): Promise<CapturedScreen> {
    const meta = pageMeta(pageDefinition);
    if (!meta) throw new ScreenManualError('capture() needs a page made by definePage()');
    if (!SCREEN_NAME.test(options.screen)) throw new ScreenManualError(`screen name "${options.screen}" must be kebab-case`);

    const { marks, entries, absent } = await this.locateAll(meta.elements);
    if (!entries.length) warn.log(`[manual] ${options.screen}: no element of ${meta.name} is on screen; the screenshot has no badges`);

    fs.mkdirSync(this.outDir, { recursive: true });
    const image = path.join(this.outDir, `${options.screen}.png`);
    const overlay = new BadgeOverlay(this.app.page);
    await overlay.show(marks);
    try {
      if (options.region) await options.region.screenshot({ path: image });
      else await this.app.page.screenshot({ path: image, fullPage: true });
    } finally {
      await overlay.remove();
    }

    const legend = new ScreenLegend(options.title ?? meta.name, path.basename(image), entries, absent, {
      date: new Date().toISOString().slice(0, 10),
      environment: process.env.TEST_ENV ?? 'unknown',
      route: routeOf(this.app.page.url()),
    });
    const legendFile = path.join(this.outDir, `${options.screen}.md`);
    fs.writeFileSync(legendFile, legend.render());
    info.success(`[manual] ${options.screen}`, { numbered: entries.length, absent: absent.length, legend: legendFile });
    return { image, legend: legendFile, entries, absent };
  }

  /** Each element on screen gets the next number; every other one is recorded with its reason. */
  private async locateAll(elements: readonly UIElement<any>[]): Promise<{ marks: Mark[]; entries: LegendEntry[]; absent: LegendAbsence[] }> {
    const marks: Mark[] = [];
    const entries: LegendEntry[] = [];
    const absent: LegendAbsence[] = [];
    for (const element of elements) {
      const found = await this.find(element);
      if ('reason' in found) {
        debug.log(`[manual] ${element.key}: ${found.reason}`);
        absent.push({ key: element.key, reason: found.reason });
        continue;
      }
      const number = entries.length + 1;
      debug.log(`[manual] ${number}: ${element.key}`, { x: found.box.x, y: found.box.y });
      marks.push({ number, ...found.box });
      entries.push({
        number,
        name: element.displayText,
        key: element.key,
        kind: element.capability,
        description: element.description,
        matches: found.matches > 1 ? found.matches : undefined,
      });
    }
    return { marks, entries, absent };
  }

  /** Where the element is on the page, or why it can't be numbered. */
  private async find(element: UIElement<any>): Promise<Found | { reason: string }> {
    let locator: Locator;
    try {
      locator = this.app.locate(element);
    } catch (err) {
      // A parameterized element (no arguments to fill its template) or a key with no value yet
      // is a normal state for documentation, recorded in the legend. Anything else is a bug.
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
}

export interface CaptureOptions {
  /** File name for the screen, kebab-case: "login", "order-details". */
  screen: string;
  /** Heading of the legend; defaults to the page definition's name. */
  title?: string;
  /** Screenshot only this region (a dialog, a form) instead of the full page. */
  region?: Locator;
}

export interface CapturedScreen {
  image: string;
  legend: string;
  entries: readonly LegendEntry[];
  absent: readonly LegendAbsence[];
}

export class ScreenManualError extends VoidError {
  constructor(message: string) {
    super(`ScreenManual: ${message}`);
  }
}

const SCREEN_NAME = /^[a-z0-9]+(-[a-z0-9]+)*$/;

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}
interface Mark extends Box {
  number: number;
}
interface Found {
  matches: number;
  box: Box;
}

/**
 * The numbered badges and outlines drawn on the page for the screenshot, in one container that
 * is removed afterwards so the page is left as it was.
 */
class BadgeOverlay {
  private static readonly CONTAINER_ID = '__void_screen_manual__';
  private static readonly COLOR = '#d6336c';

  constructor(private readonly page: Page) {}

  async show(marks: readonly Mark[]): Promise<void> {
    await this.page.evaluate(
      ({ marks, id, color }) => {
        const container = document.createElement('div');
        container.id = id;
        container.style.cssText = 'position:absolute;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;';
        for (const m of marks) {
          const outline = document.createElement('div');
          outline.style.cssText = `position:absolute;left:${m.x - 2}px;top:${m.y - 2}px;width:${m.width + 4}px;height:${m.height + 4}px;border:2px solid ${color};border-radius:4px;box-sizing:border-box;`;
          const badge = document.createElement('div');
          badge.textContent = String(m.number);
          badge.style.cssText = `position:absolute;left:${Math.max(0, m.x - 12)}px;top:${Math.max(0, m.y - 12)}px;min-width:22px;height:22px;padding:0 4px;border-radius:11px;background:${color};color:#fff;font:bold 13px/22px sans-serif;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.4);`;
          container.append(outline, badge);
        }
        document.body.append(container);
      },
      { marks: [...marks], id: BadgeOverlay.CONTAINER_ID, color: BadgeOverlay.COLOR }
    );
  }

  async remove(): Promise<void> {
    await this.page.evaluate((id) => document.getElementById(id)?.remove(), BadgeOverlay.CONTAINER_ID);
  }
}

function routeOf(url: string): string {
  const parsed = new URL(url);
  return parsed.pathname + parsed.search;
}

function firstLine(err: unknown): string {
  return (err as Error).message.split('\n')[0];
}
