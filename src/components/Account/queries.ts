/**
 * The account feature's React Query wiring.
 *
 * Everything the browser asks the auth endpoints goes through here so that the
 * session lives in one cache entry: the `me` read fills it, signing in and out
 * write to it, and the nav re-renders off it. That is what keeps the flows to a
 * single round-trip each — a sign-in confirms itself with the read it needs
 * anyway, and a sign-out needs no read at all.
 *
 * These are option factories rather than hooks so the part worth pinning — which
 * key the session lives under, what each call leaves in it, and when a cached
 * answer may stand in for a fresh one — can be exercised against a real
 * QueryClient without a DOM.
 */
import type { QueryClient } from "@tanstack/react-query";

import { type SiteAuth, isNoAccountReason, readAccount } from "@/lib/auth";

import {
  type SessionConfirmation,
  type SubmitVariables,
  type SubmitView,
  resolveSubmit,
  submitStep,
} from "./submit";

/** Where the signed-in visitor is cached. Per site, as the endpoint is. */
export const accountQueryKey = (siteKey: string) =>
  ["account", siteKey] as const;

/**
 * The session lookup.
 *
 * Deliberately carries no cache settings of its own: it inherits the same
 * staleness the rest of the client queries get from `QueryProvider`. The
 * QueryClient is built fresh per page load and lives only in this tab, so there
 * is no cache here to outlast the visitor it belongs to — and the request itself
 * sends `no-store`, which is what stops an HTTP cache from doing that either.
 */
export const accountQueryOptions = (auth: SiteAuth) => ({
  queryKey: accountQueryKey(auth.siteKey),
  queryFn: () => readAccount(auth),
});

/**
 * Reads `me` with the cookie a sign-in just set, and leaves the answer in the
 * cache for the nav.
 *
 * Deliberately a bare read rather than `fetchQuery`: React Query hands a second
 * caller the request a query already has in flight, which here would be the
 * nav's own — sent before the cookie existed, so it answers signed out and a
 * working login gets reported as a session that did not stick. Cancelling that
 * request first is also what stops its stale answer landing on top of the
 * session written here.
 */
const confirmSession = async (
  queryClient: QueryClient,
  auth: SiteAuth,
): Promise<SessionConfirmation> => {
  const queryKey = accountQueryKey(auth.siteKey);

  await queryClient.cancelQueries({ queryKey });

  const result = await auth.getSession();

  if (result.ok) {
    queryClient.setQueryData(queryKey, result.data);

    return "confirmed";
  }

  if (!isNoAccountReason(result.reason)) {
    // A read that did not get through says nothing about whether the cookie
    // stuck, and the API answered 200 — so take the sign-in at its word rather
    // than telling the visitor their browser refused it. Nothing is written
    // here: the nav's own query refetches and settles it either way. Not
    // awaited, because that refetch carries React Query's retry backoff and
    // the form would sit disabled through all of it.
    void queryClient.invalidateQueries({ queryKey });

    return "confirmed";
  }

  queryClient.setQueryData(queryKey, null);

  // Either the browser refused the cookie, or it kept one this site cannot use.
  // Clearing it covers both — otherwise that second visitor is left holding a
  // live session the nav cannot see and the dialog offers no way to drop.
  await auth.signOut();

  return result.reason;
};

/**
 * One step of signing in, resolved all the way to what the form should show.
 *
 * The outcome is the mutation's data rather than a rejection: moving on to the
 * next code is an ordinary answer to render, and a refusal carries the API's own
 * words, which a thrown `Error` would flatten into a message indistinguishable
 * from a translatable one.
 */
export const signInMutationOptions = (
  queryClient: QueryClient,
  auth: SiteAuth,
) => ({
  mutationKey: [...accountQueryKey(auth.siteKey), "signIn"],
  mutationFn: async (variables: SubmitVariables): Promise<SubmitView> => {
    const outcome = await submitStep(auth, variables);

    // A 200 says the API set the session cookie, not that the browser kept it,
    // so a sign-in is only believed once `me` reports it. That read doubles as
    // the cache update, so the nav needs no second request. Asking for a code
    // signs nobody in, and is not worth asking about.
    return resolveSubmit(
      outcome.kind === "signed-in"
        ? {
            ...outcome,
            confirmation: await confirmSession(queryClient, auth),
          }
        : outcome,
    );
  },
});

/**
 * Signing out. Unlike the sign-in form there is nothing to say but that it
 * did not work, so a refusal is left to React Query's error state.
 */
export const signOutMutationOptions = (
  queryClient: QueryClient,
  auth: SiteAuth,
) => ({
  mutationKey: [...accountQueryKey(auth.siteKey), "signOut"],
  mutationFn: async () => {
    const result = await auth.signOut();

    if (!result.ok) {
      throw new Error(result.error ?? "Sign out failed");
    }

    // Same hazard the sign-in guards against, from the other direction: a `me`
    // read in flight was sent while the session was still live, and React Query
    // writes whatever a request resolves with regardless of what reached the
    // cache meanwhile — so it would put the signed-out visitor's name back.
    await queryClient.cancelQueries({
      queryKey: accountQueryKey(auth.siteKey),
    });

    return result.data;
  },
  onSuccess: () => {
    // The response that just arrived is the one that cleared the session
    // cookie, so there is nothing left to find out; re-reading `me` would only
    // spend a round-trip confirming what the 200 already said.
    queryClient.setQueryData(accountQueryKey(auth.siteKey), null);
  },
});
