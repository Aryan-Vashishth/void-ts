import type { Action } from './Action';

/**
 * The action layer's public surface: what specs and flows import.
 *
 *   import { flow, navigateTo } from '../../core/actions';
 */
export { Action, ElementAction, type ActionContext } from './Action';
export * from './elementActions';
export * from './pageActions';
export * from './queries';

/** A reusable sequence of actions: `const signIn = (u, p) => flow(USER.type(u), PASS.type(p), SUBMIT.click())`. */
export function flow(...actions: Action[]): Action[] {
  return actions;
}
