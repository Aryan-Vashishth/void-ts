import { clickable, readOnly, typeable } from '../../../core/elements/capabilities';
import { definePage } from '../../../core/elements/definePage';

/**
 * EXAMPLE element page (the public SauceDemo app, same pages as void's Java examples).
 * Structure and capabilities only: the locators are in pages/locators/SauceLoginPage/.
 */
export const SauceLoginPage = definePage('SauceLoginPage', {
  LoginForm: {
    Credentials: {
      USERNAME_FIELD: typeable(),
      PASSWORD_FIELD: typeable(),
    },
    Buttons: {
      LOGIN_BUTTON: clickable(),
    },
  },
  ErrorMessage: {
    Labels: {
      ERROR_BANNER: readOnly(),
    },
    Buttons: {
      ERROR_DISMISS: clickable(),
    },
  },
});
