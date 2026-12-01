/**
 * Where each callout of a screen manual goes: a `#id` badge with the element's name beside it,
 * joined to the element by a leader line, placed outside the element so nothing it points at is
 * covered. Pure geometry (no browser), so it is unit-tested directly; BadgeOverlay draws the result.
 *
 * Each callout tries the sides in order: above the element, below it, to its right, to its left.
 * It takes the first position that stays on the page and overlaps no element and no callout
 * already placed. When every position collides it goes above (a busy screen beats a missing
 * callout).
 */

export interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** An element to call out: its box on the page, its #id and its name. */
export interface CalloutTarget {
  id: string;
  label: string;
  box: Box;
}

/** A placed callout, in page coordinates. */
export interface Callout {
  target: CalloutTarget;
  side: string;
  badge: Box;
  labelBox: Box;
  /** The leader line, from the element's edge to the badge. */
  line: { x1: number; y1: number; x2: number; y2: number };
}

/** Sizes, in CSS pixels, shared with the overlay that draws them. */
export const CALLOUT_STYLE = {
  badgeHeight: 24,
  labelHeight: 18,
  /** Length of the leader line between the element and the badge. */
  lineLength: 26,
  /** Gap between the badge and the label. */
  gap: 4,
  /** Approximate glyph width of the badge and label fonts, to size them before drawing. */
  charWidth: 8,
  badgePadding: 16,
  /** Distance kept from the page's edges. */
  margin: 4,
} as const;

/** The badge and label sizes of one target, and the page-clamping rule. */
interface Measure {
  badgeWidth: number;
  labelWidth: number;
  clampX(x: number, width: number): number;
}

/** One side a callout can sit on, and how a callout is laid out there. */
abstract class Side {
  abstract readonly name: string;
  abstract place(target: CalloutTarget, measure: Measure): Callout;
}

/** Above or below: badge centred over the element, the label stacked beyond it. */
abstract class VerticalSide extends Side {
  place(target: CalloutTarget, m: Measure): Callout {
    const s = CALLOUT_STYLE;
    const centerX = target.box.x + target.box.width / 2;
    const badgeY = this.badgeY(target.box);
    return {
      target,
      side: this.name,
      badge: { x: m.clampX(centerX - m.badgeWidth / 2, m.badgeWidth), y: badgeY, width: m.badgeWidth, height: s.badgeHeight },
      labelBox: { x: m.clampX(centerX - m.labelWidth / 2, m.labelWidth), y: this.labelY(badgeY), width: m.labelWidth, height: s.labelHeight },
      line: { x1: centerX, y1: this.edgeY(target.box), x2: centerX, y2: this.badgeEdgeY(badgeY) },
    };
  }
  protected abstract badgeY(box: Box): number;
  protected abstract labelY(badgeY: number): number;
  protected abstract edgeY(box: Box): number;
  protected abstract badgeEdgeY(badgeY: number): number;
}

class Above extends VerticalSide {
  readonly name = 'above';
  protected badgeY(box: Box): number {
    return box.y - CALLOUT_STYLE.lineLength - CALLOUT_STYLE.badgeHeight;
  }
  protected labelY(badgeY: number): number {
    return badgeY - CALLOUT_STYLE.gap - CALLOUT_STYLE.labelHeight;
  }
  protected edgeY(box: Box): number {
    return box.y;
  }
  protected badgeEdgeY(badgeY: number): number {
    return badgeY + CALLOUT_STYLE.badgeHeight;
  }
}

class Below extends VerticalSide {
  readonly name = 'below';
  protected badgeY(box: Box): number {
    return box.y + box.height + CALLOUT_STYLE.lineLength;
  }
  protected labelY(badgeY: number): number {
    return badgeY + CALLOUT_STYLE.badgeHeight + CALLOUT_STYLE.gap;
  }
  protected edgeY(box: Box): number {
    return box.y + box.height;
  }
  protected badgeEdgeY(badgeY: number): number {
    return badgeY;
  }
}

/** Right or left: badge level with the element's centre, the label further out on the same line. */
abstract class HorizontalSide extends Side {
  place(target: CalloutTarget, m: Measure): Callout {
    const s = CALLOUT_STYLE;
    const centerY = target.box.y + target.box.height / 2;
    const badgeX = this.badgeX(target.box, m.badgeWidth);
    return {
      target,
      side: this.name,
      badge: { x: badgeX, y: centerY - s.badgeHeight / 2, width: m.badgeWidth, height: s.badgeHeight },
      labelBox: { x: this.labelX(badgeX, m), y: centerY - s.labelHeight / 2, width: m.labelWidth, height: s.labelHeight },
      line: { x1: this.edgeX(target.box), y1: centerY, x2: this.badgeEdgeX(badgeX, m.badgeWidth), y2: centerY },
    };
  }
  protected abstract badgeX(box: Box, badgeWidth: number): number;
  protected abstract labelX(badgeX: number, m: Measure): number;
  protected abstract edgeX(box: Box): number;
  protected abstract badgeEdgeX(badgeX: number, badgeWidth: number): number;
}

class Right extends HorizontalSide {
  readonly name = 'right';
  protected badgeX(box: Box): number {
    return box.x + box.width + CALLOUT_STYLE.lineLength;
  }
  protected labelX(badgeX: number, m: Measure): number {
    return badgeX + m.badgeWidth + CALLOUT_STYLE.gap;
  }
  protected edgeX(box: Box): number {
    return box.x + box.width;
  }
  protected badgeEdgeX(badgeX: number): number {
    return badgeX;
  }
}

class Left extends HorizontalSide {
  readonly name = 'left';
  protected badgeX(box: Box, badgeWidth: number): number {
    return box.x - CALLOUT_STYLE.lineLength - badgeWidth;
  }
  protected labelX(badgeX: number, m: Measure): number {
    return badgeX - CALLOUT_STYLE.gap - m.labelWidth;
  }
  protected edgeX(box: Box): number {
    return box.x;
  }
  protected badgeEdgeX(badgeX: number, badgeWidth: number): number {
    return badgeX + badgeWidth;
  }
}

export class CalloutLayout {
  /** Order of preference. */
  private static readonly SIDES: readonly Side[] = [new Above(), new Below(), new Right(), new Left()];
  private readonly placed: Box[] = [];

  constructor(
    private readonly page: { width: number; height: number },
    private readonly targets: readonly CalloutTarget[]
  ) {}

  place(): Callout[] {
    return this.targets.map((target) => {
      const measure = this.measure(target);
      const options = CalloutLayout.SIDES.map((side) => side.place(target, measure));
      const chosen = options.find((c) => this.fits(c)) ?? options[0];
      this.placed.push(chosen.badge, chosen.labelBox);
      return chosen;
    });
  }

  private measure(target: CalloutTarget): Measure {
    const s = CALLOUT_STYLE;
    return {
      badgeWidth: `#${target.id}`.length * s.charWidth + s.badgePadding,
      labelWidth: target.label.length * s.charWidth,
      clampX: (x, width) => Math.min(Math.max(x, s.margin), this.page.width - width - s.margin),
    };
  }

  private fits(callout: Callout): boolean {
    const obstacles = [...this.targets.map((t) => t.box), ...this.placed];
    return [callout.badge, callout.labelBox].every((b) => this.onPage(b) && !obstacles.some((o) => overlaps(b, o)));
  }

  private onPage(b: Box): boolean {
    const m = CALLOUT_STYLE.margin;
    return b.x >= m && b.y >= m && b.x + b.width <= this.page.width - m && b.y + b.height <= this.page.height - m;
  }
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
