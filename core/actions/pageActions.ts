import { Action, type ActionContext } from './Action';

/**
 * Actions on the page itself rather than on an element. They run through the same pipeline as
 * element actions (VoidApp.run), so anything that applies to every step (logging, failure
 * reporting, future hooks) applies to them too. void's facade navigation bypassed its pipeline
 * and missed hooks and tracing until ADR-022 moved it back.
 */

/** Goes to a URL (absolute, or relative to the project's baseURL). */
export class NavigateAction extends Action {
  constructor(readonly url: string) {
    super();
  }
  describe(): string {
    return `navigate to ${this.url}`;
  }
  async perform(context: ActionContext): Promise<void> {
    await context.ui.navigate(this.url);
  }
}

/** `flow(navigateTo('/login'), USER.type(u), ...)`. */
export function navigateTo(url: string): NavigateAction {
  return new NavigateAction(url);
}
