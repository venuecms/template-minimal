/**
 * Root of the VenueCMS app. Browser requests to `/api/*` are rewritten here by
 * `src/proxy.ts`, so this is also the origin that serves the hosted account
 * screens — the change-password form a reset email links to.
 *
 * Overridable because a deployment pointed at a staging VenueCMS has to send
 * its reset emails there too; a link back to production carries a token that
 * origin has never seen. `NEXT_PUBLIC_` because the reset request is made from
 * the browser, so the value has to survive into the client bundle.
 *
 * Both uses append a path, so a trailing slash in the override is dropped
 * rather than left to produce `//api/...` — which the API answers with a 404.
 */
export const VENUE_APP_URL = (
  process.env.NEXT_PUBLIC_VENUE_APP_URL || "https://app.venuecms.com"
).replace(/\/+$/, "");
