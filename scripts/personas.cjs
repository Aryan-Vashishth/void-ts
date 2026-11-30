/**
 * Single source for the QA persona list. CJS for the same reason as env.cjs:
 * playwright.config.ts and tests/auth.setup.ts require() this under CJS transpilation;
 * scripts/run-recorder.mjs (native ESM) imports it via Node's CJS interop.
 *
 * A persona registers as a project only when BOTH its email and password are set. A role
 * with only one of the two would register a project that then fails at runtime on a missing
 * storageState file, which looks like a broken environment rather than a config gap.
 */
const fs = require('node:fs');
const path = require('node:path');

// Edit this list to match your app's user types. Add the same two keys to every
// env/env.*.example file. playwright.config.ts registers one project per role.
const CREDENTIAL_ROLES = [
  { name: 'user', emailVar: 'QA_USER_EMAIL', passwordVar: 'QA_USER_PASSWORD' },
  { name: 'admin', emailVar: 'QA_ADMIN_EMAIL', passwordVar: 'QA_ADMIN_PASSWORD' },
];

// Sessions an engineer captures by signing in by hand (npm run auth:adhoc), so no password
// is ever stored. Add more slot names to keep two hand-captured sessions side by side.
const ADHOC_SLOTS = ['adhoc'];

function credentialPersonaStatus() {
  const registered = [];
  const skipped = [];
  for (const role of CREDENTIAL_ROLES) {
    const email = process.env[role.emailVar];
    const password = process.env[role.passwordVar];
    if (email && password) {
      registered.push(role.name);
      continue;
    }
    const missing = [];
    if (!email) missing.push(role.emailVar);
    if (!password) missing.push(role.passwordVar);
    skipped.push({ name: role.name, reason: `missing ${missing.join(', ')}` });
  }
  return { registered, skipped };
}

function adhocSlotStatus(authDir) {
  const registered = [];
  const skipped = [];
  for (const slot of ADHOC_SLOTS) {
    const file = path.join(authDir, `${slot}.json`);
    if (fs.existsSync(file)) {
      registered.push(slot);
    } else {
      skipped.push({ name: slot, reason: `no ${file}: run npm run auth:adhoc (or codegen --save-storage=${slot})` });
    }
  }
  return { registered, skipped };
}

// Combined view used for logging and the run record: every credential-based persona plus
// every ad-hoc slot, in one registered/skipped list.
function personaStatus(authDir) {
  const credentials = credentialPersonaStatus();
  const adhoc = adhocSlotStatus(authDir);
  return {
    registered: [...credentials.registered, ...adhoc.registered],
    skipped: [...credentials.skipped, ...adhoc.skipped],
  };
}

module.exports = { CREDENTIAL_ROLES, ADHOC_SLOTS, credentialPersonaStatus, adhocSlotStatus, personaStatus };
