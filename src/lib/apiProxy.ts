/**
 * Which `/api/*` paths `src/proxy.ts` will rewrite onto VenueCMS.
 *
 * Deliberately a list rather than everything under `/api/`. That rewrite
 * attaches this site's API key and forwards the visitor's cookies, so whatever
 * it matches is reachable by anyone who loads the site — and now that logging
 * in puts a VenueCMS session cookie on this origin, a `backend/*` path matched
 * here would let a site's own pages act with its admins' privileges.
 *
 * The three kinds of path below are what the template itself asks for. A site
 * that adds client-side calls of its own adds them here; anything not listed is
 * answered 404 rather than quietly proxied.
 */
const PROXIED_API_PATHS = [
  // Published content and the public auth endpoints, for any API version.
  /^\/api\/v\d+\/[^/]+\/public\/[^?]*$/,
  // Not site-scoped and not versioned; takes an email address and nothing else.
  /^\/api\/auth\/resetPassword$/,
];

export const isProxiedApiPath = (pathname: string) =>
  PROXIED_API_PATHS.some((pattern) => pattern.test(pathname));
