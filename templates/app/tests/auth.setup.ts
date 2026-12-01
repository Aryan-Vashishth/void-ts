import { defineAuthSetup } from '@void-ts/web-automation/auth/defineAuthSetup';
import { LoginPage } from '../pages/appPages/LoginPage';

/**
 * The `setup` project: logs in each persona with credentials (app.config.cjs names them) through
 * this app's sign-in screen and saves the session for the ui:* and api:* projects.
 */
defineAuthSetup((page) => new LoginPage(page));
