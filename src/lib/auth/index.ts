/**
 * The account feature's transport: the SDK's public auth calls, bound to this
 * site.
 *
 * This used to be hand-rolled `fetch` against the auth endpoints, for a reason
 * that has since been fixed rather than gone away: the client the rest of
 * `@venuecms/sdk-next` configures is built for cached server reads — it points
 * at `app.venuecms.com`, sends `Authorization: Bearer ${VENUE_API_KEY}` and
 * revalidates every 60s — and each of those breaks a browser login. So the SDK
 * puts auth behind its own entry point, which builds a client of its own:
 * same-origin, unauthenticated, `no-store`. Importing it does not pull the
 * other one in.
 *
 * Same-origin is what the template needs. These calls go to the relative
 * `/api/*` paths that `src/proxy.ts` rewrites onto VenueCMS, and because the
 * rewrite keeps the browser on this site's origin, the Supabase session cookies
 * the API sets come back scoped to this domain. That is what keeps a visitor
 * signed in across requests, so nothing in a sign-in response needs storing.
 *
 * Signing in is by emailed one-time code only: there is no password anywhere in
 * here, and so nothing to reset.
 */
import type { PublicSession } from "@venuecms/sdk-next";
import {
  type AuthFailureReason,
  type AuthRequestOptions,
  createAuth,
} from "@venuecms/sdk-next/auth";

/**
 * A signed-in visitor's account on this site.
 *
 * `name` is whatever the account carries, which for one created through public
 * signup is the email address it was created with. The API declares it
 * nullable, so callers label a nameless account rather than treating it as no
 * session — having a record at all is what makes a visitor signed in.
 */
export type Account = PublicSession;

/** The SDK's auth calls, with this site's key bound into them. */
export type SiteAuth = ReturnType<typeof createAuth> & { siteKey: string };

/**
 * Binds the auth calls to one site.
 *
 * `siteKey` rides along with them because the one thing the template still needs
 * it for is the cache key the session lives under, and taking it off the binding
 * is what stops the key and the requests disagreeing about which site they are
 * for.
 *
 * `options` is how tests reach these: the SDK's default `basePath` is the
 * current origin, which is the right answer in a browser and no answer at all
 * where there is no origin to resolve a relative URL against.
 */
export const createSiteAuth = (
  siteKey: string,
  options: Pick<AuthRequestOptions, "basePath" | "fetch"> = {},
): SiteAuth => ({ siteKey, ...createAuth({ siteKey, ...options }) });

/**
 * The two refusals that mean this site has no session to show.
 *
 * Both leave the visitor without an account here, but only the first means they
 * can fix it by logging in: `not_on_site` is a session the API does honour, for
 * an account with no record on *this* site — VenueCMS accounts span every site
 * it hosts — so the credentials will keep working and the session will keep not
 * counting. Which of the two it is only matters to someone who has just tried;
 * to the nav they are the same answer.
 */
export type NoAccountReason = "no_session" | "not_on_site";

export const isNoAccountReason = (
  reason: AuthFailureReason,
): reason is NoAccountReason =>
  reason === "no_session" || reason === "not_on_site";

/**
 * Resolves to the signed-in visitor, or null when this site has no session.
 *
 * Rejects rather than answering null for everything else, because those two
 * outcomes are not interchangeable: a null that meant "the read did not get
 * through" would be acted on as "nobody is signed in", and a sign-in that could
 * not be confirmed would be shown to the visitor as a browser that refused the
 * cookie. Callers decide what an unanswered question means; this only answers
 * the ones it can.
 */
export const readAccount = async (auth: SiteAuth): Promise<Account | null> => {
  const result = await auth.getSession();

  if (result.ok) {
    return result.data;
  }

  if (isNoAccountReason(result.reason)) {
    return null;
  }

  throw new Error(
    `Session lookup failed with ${result.reason} (${result.status})`,
  );
};
