'use strict';
/**
 * Which of the current app's personas can run. Personas are declared per app in its
 * app.config.cjs; this decides which are usable right now:
 *
 *   credential persona  registers only when BOTH its email and password env vars are set: a
 *                       half-configured one would register a project that then fails on a
 *                       missing session file, which looks like a broken environment.
 *   ad-hoc slot         a session captured by hand (npm run auth:adhoc); registers when its
 *                       saved session file exists. No password is ever stored.
 *
 * CommonJS: the TypeScript config, the auth setup and the .mjs run recorder all load it.
 */
const fs = require('node:fs');
const path = require('node:path');

class PersonaStatus {
  /**
   * @param {import('./AppContext.cjs').AppContext} app
   * @param {string} testEnv
   */
  constructor(app, testEnv) {
    this.app = app;
    this.testEnv = testEnv;
  }

  /** Credential personas with both values set, as { name, email, password }. */
  credentialed() {
    return this.app.personas
      .map((role) => ({ name: role.name, email: process.env[role.emailVar], password: process.env[role.passwordVar] }))
      .filter((p) => p.email && p.password);
  }

  /** Every persona and slot, split into registered names and skipped ones with the reason. */
  summary() {
    const registered = [];
    const skipped = [];
    for (const role of this.app.personas) {
      const missing = [role.emailVar, role.passwordVar].filter((key) => !process.env[key]);
      if (missing.length) skipped.push({ name: role.name, reason: `missing ${missing.join(', ')}` });
      else registered.push(role.name);
    }
    for (const slot of this.app.adhocSlots) {
      const file = path.join(this.app.authDir(this.testEnv), `${slot}.json`);
      if (fs.existsSync(file)) registered.push(slot);
      else skipped.push({ name: slot, reason: `no ${this.app.display(file)}: run npm run auth:adhoc` });
    }
    return { registered, skipped };
  }

  /** Ad-hoc slots whose saved session exists. */
  registeredAdhocSlots() {
    return this.app.adhocSlots.filter((slot) => fs.existsSync(path.join(this.app.authDir(this.testEnv), `${slot}.json`)));
  }
}

module.exports = { PersonaStatus };
