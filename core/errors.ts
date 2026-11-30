/**
 * Named framework errors. A plain Error from the framework is indistinguishable from one thrown
 * by the app or by a spec's own code; these let a reader (and a catch) tell which layer failed.
 * void had none and every framework failure surfaced as a bare runtime exception (its
 * exception-handling audit, 2026-07).
 *
 * Messages always name the file and key involved and the command that fixes it.
 */
export abstract class VoidError extends Error {
  protected constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
    this.name = new.target.name;
  }
}

/** The locator registry can't answer: file missing or malformed, key missing or empty. */
export class LocatorRegistryError extends VoidError {
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
  }
}

/** A locator value doesn't follow the grammar in core/locators/strategy.ts. */
export class LocatorSyntaxError extends VoidError {
  constructor(message: string) {
    super(message);
  }
}

/** A template's `{n}` placeholders and the element's arguments disagree. */
export class LocatorTemplateError extends VoidError {
  constructor(message: string) {
    super(message);
  }
}
