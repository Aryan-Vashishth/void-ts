import { clickable, readOnly, typeable } from '@void-ts/web-automation/core/elements/capabilities';
import { definePage } from '@void-ts/web-automation/core/elements/definePage';

/**
 * EXAMPLE element page (the public SauceDemo app, same pages as void's Java examples).
 * Structure, capabilities and what each element does (for screen manuals); the locators are in
 * pages/locators/SauceLoginPage/.
 */
export const SauceLoginPage = definePage('SauceLoginPage', {
  LoginForm: {
    Credentials: {
      USERNAME_FIELD: typeable().describedAs('The account name to sign in with'),
      PASSWORD_FIELD: typeable().describedAs("The account's password; shown masked"),
    },
    Buttons: {
      LOGIN_BUTTON: clickable().describedAs('Signs in with the entered username and password'),
    },
  },
  ErrorMessage: {
    Labels: {
      ERROR_BANNER: readOnly().describedAs('Explains why the last sign-in attempt failed'),
    },
    Buttons: {
      ERROR_DISMISS: clickable().describedAs('Closes the error banner'),
    },
  },
});
