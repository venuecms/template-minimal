/**
 * Root of the VenueCMS app. Browser requests to `/api/*` are rewritten here by
 * `src/proxy.ts`.
 *
 * Overridable so a deployment can be pointed at a staging VenueCMS. The name is
 * `NEXT_PUBLIC_` for the deployments that already set it; only the server
 * reads it now.
 *
 * A path is appended, so a trailing slash in the override is dropped rather
 * than left to produce `//api/...` — which the API answers with a 404.
 */
export const VENUE_APP_URL = (
  process.env.NEXT_PUBLIC_VENUE_APP_URL || "https://app.venuecms.com"
).replace(/\/+$/, "");
