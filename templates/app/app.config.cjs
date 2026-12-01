/**
 * This application under test: its name and its personas. Read by the framework
 * (@void-ts/web-automation/core/app/AppContext.cjs) for projects, logins, run records and CI.
 *
 * personas: one entry per user type. A persona runs only when both env vars are set in
 *   env/.env.<TEST_ENV>; add the same two keys to every env/env.*.example. Leave the list empty
 *   for an app with no login: every layer then runs as one anonymous project.
 * adhocSlots: sessions captured by hand (npm run auth:adhoc), so no password is stored.
 */
module.exports = {
  name: 'app-template',
  personas: [
    { name: 'user', emailVar: 'QA_USER_EMAIL', passwordVar: 'QA_USER_PASSWORD' },
    { name: 'admin', emailVar: 'QA_ADMIN_EMAIL', passwordVar: 'QA_ADMIN_PASSWORD' },
  ],
  adhocSlots: ['adhoc'],
};
