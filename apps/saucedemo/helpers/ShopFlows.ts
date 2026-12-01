import { flow, navigateTo, type Action } from '@void-ts/web-automation/core/actions';
import { envData } from '../fixtures/envData';
import { SauceLoginPage } from '../pages/elements/shop/SauceLoginPage';

const { LoginForm } = SauceLoginPage;

/**
 * SauceDemo's reusable flows: sequences of actions, plain values until `app.run()` executes
 * them, so every spec reaches a screen the same way. Nav map: docs/nav-map/shop.md.
 */
export class ShopFlows {
  /** Opens the sign-in screen (flow: sign-in). */
  static openSignIn(): Action[] {
    return flow(navigateTo('/'));
  }

  /** Signs in with the given account from the sign-in screen (flow: sign-in). */
  static signIn(username: string, password: string): Action[] {
    return flow(
      LoginForm.Credentials.USERNAME_FIELD.type(username),
      LoginForm.Credentials.PASSWORD_FIELD.type(password),
      LoginForm.Buttons.LOGIN_BUTTON.click()
    );
  }

  /** Opens the shop and signs in as the standard demo user, landing on the product list. */
  static signInAsStandardUser(): Action[] {
    const { username, password } = envData.standardUser();
    return flow(...ShopFlows.openSignIn(), ...ShopFlows.signIn(username, password));
  }
}
