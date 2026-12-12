/**
 * Browser-side calls to the VenueCMS auth endpoints.
 *
 * These all go through the relative `/api/*` paths that `src/proxy.ts` rewrites
 * onto the VenueCMS app, which matters for two reasons: the proxy attaches this
 * site's API key, and — because the rewrite keeps the browser on this site's
 * origin — the Supabase session cookies the API sets come back scoped to this
 * domain. That is what keeps a visitor signed in across requests, so nothing in
 * a sign-in response needs to be stored by the template.
 *
 * Signing in is by emailed one-time code only: there is no password anywhere in
 * here, and so nothing to reset.
 */
import type { PublicSignOutResponse } from "@venuecms/sdk-next";

/**
 * A signed-in visitor, as reported by the site's `me` endpoint.
 *
 * `name` is whatever the account carries, which for one created through public
 * signup is the email address it was created with. It can also be empty, so
 * callers label an empty name rather than treating it as no session — having a
 * record at all is what makes a visitor signed in.
 */
export type Account = {
  name: string;
  roles: Array<{ name: string }>;
};

/**
 * What verifying an emailed code answers with. `mfaRequired` is set when the
 * account has an authenticator app enrolled: the code proved the address, and
 * the session is not usable until `verifySecondFactor` has cleared it too.
 */
export type CodeVerification = {
  mfaRequired?: boolean;
};

/**
 * The auth endpoints answer a failure with a human-readable `error` string
 * rather than throwing, so callers get one shape to branch on. `error` is null
 * when the failure produced no message to show — a dropped connection, or a
 * body the API did not fill in — and the caller supplies a translated one.
 */
export type AuthResult<TData> =
  | { ok: true; data: TData }
  | { ok: false; error: string | null };

const isErrorBody = (value: unknown): value is { error: string } =>
  typeof value === "object" &&
  value !== null &&
  "error" in value &&
  typeof value.error === "string";

const isNamed = (value: unknown): value is { name: string } =>
  typeof value === "object" &&
  value !== null &&
  "name" in value &&
  typeof value.name === "string";

/**
 * Normalises a `me` record, defaulting the name and roles a site may not set.
 * Only a record that is not an object at all counts as no account.
 */
const toAccount = (value: unknown): Account | null => {
  if (typeof value !== "object" || value === null) {
    return null;
  }

  const name = isNamed(value) ? value.name : "";
  const roles =
    "roles" in value && Array.isArray(value.roles)
      ? value.roles.filter(isNamed)
      : [];

  return { name, roles };
};

/**
 * The API's `{ error }` message, or null when it did not send one — the caller
 * translates a generic message in that case rather than showing English here.
 */
const readError = async (response: Response): Promise<string | null> => {
  const body: unknown = await response.json().catch(() => null);

  return isErrorBody(body) ? body.error : null;
};

const authUrl = (siteKey: string, action: string) =>
  `/api/v2/${encodeURIComponent(siteKey)}/public/auth/${action}`;

const postJson = async <TData>(
  url: string,
  body?: Record<string, unknown>,
): Promise<AuthResult<TData>> => {
  // A dropped connection or an unparseable body has to come back as a result
  // the form can render, which is why nothing here rejects: the mutation that
  // wraps these keeps its error state for an API that refused, and a thrown
  // network failure would be indistinguishable from one.
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body ?? {}),
    });

    if (!response.ok) {
      return { ok: false, error: await readError(response) };
    }

    // A success with nothing in it is still a success; only the status says
    // whether the call worked.
    const data: unknown = await response.json().catch(() => null);

    return { ok: true, data: (data ?? {}) as TData };
  } catch {
    return { ok: false, error: null };
  }
};

/**
 * Asks for a one-time code to be emailed.
 *
 * There is no separate sign-up call: the API mails a code to an address it has
 * an account for on this site, and to a new one only where the site has opted
 * into public signups. It answers the same either way, so a success here means
 * "asked", not "sent" — the form must not claim a code is on its way.
 */
export const requestCode = (siteKey: string, { email }: { email: string }) =>
  postJson<{ success?: boolean }>(authUrl(siteKey, "otp"), { email });

/**
 * Trades the emailed code for a session. The address rides along because the
 * code is only meaningful against the one it was sent to.
 */
export const verifyCode = (
  siteKey: string,
  { email, token }: { email: string; token: string },
) =>
  postJson<CodeVerification>(authUrl(siteKey, "otp/verify"), { email, token });

/**
 * Clears the second factor for the session `verifyCode` just started. Takes
 * only the authenticator code: which factor it answers is the API's to work
 * out from the session cookie, not something the browser should be naming.
 */
export const verifySecondFactor = (
  siteKey: string,
  { code }: { code: string },
) => postJson<Record<string, never>>(authUrl(siteKey, "mfa/verify"), { code });

export const signOut = (siteKey: string) =>
  postJson<PublicSignOutResponse>(authUrl(siteKey, "signout"));

/**
 * Resolves to the signed-in visitor, or null when there is no session.
 *
 * On v1 because v2 has no `me`; it answers 200 with an empty `records` rather
 * than a 401, so an empty list is the signed-out signal.
 *
 * The one call here that rejects rather than reporting a failure, because this
 * is the one whose two outcomes are not interchangeable: a null that meant "the
 * read did not get through" would be acted on as "nobody is signed in", and a
 * sign-in that could not be confirmed would be shown to the visitor as a
 * browser that refused the cookie. Callers decide what an unanswered question
 * means; this only answers the ones it can.
 */
export const getAccount = async (siteKey: string): Promise<Account | null> => {
  const response = await fetch(
    `/api/v1/${encodeURIComponent(siteKey)}/public/me`,
    // Whose session this is depends on a cookie, so a cached copy could
    // report the previous visitor — including after they signed out.
    { cache: "no-store" },
  );

  if (!response.ok) {
    throw new Error(`Session lookup failed with ${response.status}`);
  }

  const body: unknown = await response.json();

  if (
    typeof body !== "object" ||
    body === null ||
    !("records" in body) ||
    !Array.isArray(body.records)
  ) {
    throw new Error("Session lookup answered with an unrecognised body");
  }

  const [account] = body.records;

  return toAccount(account);
};
