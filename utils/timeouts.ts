/**
 * Timeouts for slow, multi-step flows, in one place so a slower environment is a setting and
 * not an edit to every spec. One factor scales all of them:
 *
 *   npx cross-env QA_TIMEOUT_SCALE=3 npx playwright test ...   (or set it in env/.env.<TEST_ENV>)
 *
 * With no setting the factor is 1, or 2 under the `watch` profile, whose slow motion makes every
 * action take longer. Tune the base values to what your app needs on a slow day.
 */
const fromEnv = Number(process.env.QA_TIMEOUT_SCALE);

export const TIMEOUT_SCALE = Number.isFinite(fromEnv) && fromEnv > 0 ? fromEnv : process.env.QA_PROFILE === 'watch' ? 2 : 1;

/** `ms` scaled for the current environment. */
export const scaled = (ms: number): number => Math.round(ms * TIMEOUT_SCALE);

/** A page load or a first render: a navigation, a results grid, the app shell. */
export const LOAD_MS = scaled(60_000);

/** One long end-to-end test: a handful of page loads and saves. */
export const TEST_MS = scaled(300_000);

/** A setup or cleanup hook that signs in or prepares data. */
export const HOOK_MS = scaled(180_000);
