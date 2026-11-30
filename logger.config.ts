// Last modified by CLI: 2026-10-23 16:20:31 (init)
import { defineConfig } from '@void.01/advanced-logger';

// This repo runs tests with multiple workers (fullyParallel: true in playwright.config.ts),
// so console lines from different tests interleave. consoleWorker/consoleTest (new in 0.3.0)
// prefix each console line with the worker index and the running test's title, making
// interleaved output attributable without having to go dig through the per-worker trace
// files. Console-only: it doesn't change what's written to logs/<date>/.
export default defineConfig({
  consoleWorker: true,
  consoleTest: true,

  // INFO lines are cut at this many characters on the console and in partial-trace (the console
  // adds a WARN after each cut line, partial-trace one WARN per file). debug-trace and full-trace
  // always keep the full text. 500 leaves room for the start-up [personas] line and grid rows.
  // Accessibility snapshots run up to ~20,000 chars for a data table, so saveAriaSnapshot
  // (utils/helpers/ariaSnapshot.ts) writes them to a file and logs only the path; don't raise
  // the limit to fit them on the console.
  infoLogsCharLimit: 500,

  // Keys whose values print as ***. Setting this replaces the library's defaults rather than
  // adding to them, so the first seven are those defaults. The rest cover what the defaults
  // miss here: the Mailsac-Key header (utils/otp/mailsacOtp.ts), cookie and session values,
  // OTP codes and credential fields.
  redactKeys: [
    'password',
    'passwd',
    'secret',
    'token',
    'authorization',
    'apikey',
    'api_key',
    '-key',
    'cookie',
    'session',
    'otp',
    'credential',
    // Regression package (tests/regression/): verification codes, session ids and saved
    // storage state, SAML/OIDC assertions and DPoP proofs, and the Lenovo SFTP password.
    // Matched as substrings of the field name, so each is specific: a bare 'sid' or 'assertion' would also
    // mask 'side', 'president' or any assertion* field. A plain `sid` cookie is covered by 'cookie'/'session'.
    'verificationcode',
    '_sid',
    '-sid',
    'storagestate',
    'samlassertion',
    'samlresponse',
    'dpop',
    'sftppass',
  ],
  // Added by advanced-logger init: options this file did not mention.
  // ---- Common options ----
  // Set to their defaults. Change any value.
  // Console, partial-trace and the report attachment show this level and above. debug-trace and full-trace always record every level. Type: 'debug' | 'info' | 'warn' | 'error' | 'off'. Default: 'info'.
  level: 'info',
  // Print log lines to the console. Type: boolean. Default: true.
  console: true,
  // Folder for trace files and table attachments. Type: string. Default: './logs'.
  logDir: './logs',
  // Which files to write. Type: booleans. Default: { debugTrace: true, partialTrace: true, fullTrace: true, jsonl: false, tables: true }.
  files: {
    // Every level, with the caller. Type: boolean. Default: true.
    debugTrace: true,
    // The lines visible at `level`. Type: boolean. Default: true.
    partialTrace: true,
    // Every level, with the [CHAIN]. Type: boolean. Default: true.
    fullTrace: true,
    // One JSON record per log call. Type: boolean. Default: false.
    jsonl: false,
    // A CSV and a JSON file for every logged table. Type: boolean. Default: true.
    tables: true,
  },
  // Keep the newest N trace files per kind. Type: integer, or null to keep all. Default: null.
  maxLogFiles: null,
  // Keep the files of the newest N runs. Type: integer, or null to keep all. Default: null.
  maxRuns: null,
  // When the Playwright fixture attaches the test's log to the report. Type: 'on-failure' | 'always' | 'never'. Default: 'on-failure'.
  attach: 'on-failure',

  // ---- Advanced options ----
  // Commented out, so the logger picks the default (some are detected at runtime). Uncomment one to change it.
  // Colors on or off. Off overrides fg and bg. Type: boolean. Default: detected from NO_COLOR, FORCE_COLOR, the terminal and CI.
  // ansi: true,
  // Per-action text colors (needs ansi). Type: boolean. Default: true.
  // fg: true,
  // Theme background color (needs ansi). Type: boolean. Default: true.
  // bg: true,
  // Color the caller suffix separately on the console. Type: boolean. Default: false.
  // callerColor: false,
  // Timestamp format. Type: pattern string, or (date) => string. Default: 'yyyy-MM-dd HH:mm:ss.SSS'.
  // tsFormat: 'yyyy-MM-dd HH:mm:ss.SSS',
  // Separator between the parts of a line. Type: string. Default: ' │ '.
  // segmentDivider: ' │ ',
  // Max characters per table cell, when tableCellLimitEnabled is true. Type: number. Default: 40.
  // tableCellLimit: 40,
  // Cut table cells at tableCellLimit. Type: boolean. Default: false.
  // tableCellLimitEnabled: false,
  // Never delete a run with a file changed in the last N minutes. Type: number. Default: 60.
  // recentRunMinutes: 60,
  // Mask key=value secrets inside message text. Type: boolean. Default: true.
  // redactText: true,
  // Stack frames containing any of these are left out of the caller and [CHAIN]. Type: string[]. Default: ['node_modules', 'node:', '<anonymous>'].
  // suppressContains: ['node_modules', 'node:', '<anonymous>'],
  // Stack frames whose method starts with any of these are left out. Type: string[]. Default: [].
  // suppressMethodPrefixes: [],
  // When set, only frames from these paths or classes are kept. Type: string[], empty to keep all. Default: [].
  // includeOnlyPrefixes: [],
  // Frames under these folders form the [CHAIN] in full-trace. Type: string[]. Default: [process.cwd()].
  // projectRoots: [process.cwd()],
  // Also print ::error:: / ::warning:: lines for GitHub. Type: boolean. Default: true under GitHub Actions, else false.
  // githubAnnotations: false,
});
