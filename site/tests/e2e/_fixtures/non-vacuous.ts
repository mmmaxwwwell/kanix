/**
 * Non-vacuous test detection runs at config-load time via the
 * `vacuous-spec-check` step in playwright.config.ts (greps each spec
 * file for `expect(` calls). Playwright's own reporter then ensures any
 * test that fails to make assertions in the runtime path produces no
 * passing rows.
 *
 * This file is intentionally empty — kept so old imports don't break,
 * but new code should not import from here.
 */
export {};
