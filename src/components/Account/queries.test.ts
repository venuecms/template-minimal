/**
 * What the account calls leave in the query cache.
 *
 * The transport is pinned next door in `src/lib/auth`; what is worth holding
 * still here is the caching, because that is the part with no visible symptom
 * until it is wrong: a sign-in that trusts the signed-out answer already in the
 * cache reports a working login as a failure, and a sign-out that forgets to
 * write the cache leaves the nav naming a visitor who has gone.
 *
 * Driven through a real `MutationObserver` rather than by calling the option
 * objects' fields directly, so the ordering React Query actually uses — the
 * mutation function, then `onSuccess` — is what gets exercised.
 */
import {
  MutationObserver,
  type MutationObserverOptions,
  QueryClient,
  QueryObserver,
  notifyManager,
} from "@tanstack/react-query";
import { beforeEach, describe, expect, it } from "vitest";

import { type Account, createSiteAuth } from "@/lib/auth";

import {
  accountQueryKey,
  accountQueryOptions,
  signInMutationOptions,
  signOutMutationOptions,
} from "./queries";

const SITE = "sample";
/**
 * The origin the template is served from. The SDK defaults these calls to the
 * current one, which a browser resolves against the page and Node cannot
 * resolve at all, so the tests name it.
 */
const ORIGIN = "https://site.test";
const ME = `${ORIGIN}/api/v2/${SITE}/public/auth/me`;
const SIGN_OUT = `${ORIGIN}/api/v2/${SITE}/public/auth/signout`;

/** The submit that ends a sign-in. */
const codeStep = {
  step: "code" as const,
  email: "someone@example.com",
  token: "123456",
};
const ada: Account = {
  name: "Ada Lovelace",
  roles: [{ id: "role-id", name: "member", access: {} }],
};

/** Whether the mocked API currently has a session for this visitor. */
let signedIn = false;
let requestedUrls: string[] = [];

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/** How v2 refuses a session read, which is what tells the two apart. */
const noSession = () =>
  json({ error: "Unauthorized", reason: "no_session" }, 401);
const notOnSite = () =>
  json({ error: "Forbidden", reason: "not_on_site" }, 403);

/**
 * A stand-in for the API that answers `me` from `signedIn`, so a test can flip
 * the session the way a real sign-in does and see which answer the cache used.
 */
const respond = (url: string): Response =>
  url === ME
    ? signedIn
      ? json(ada)
      : noSession()
    : json({ session: {}, user: { id: "user-id" } });

/**
 * The auth binding under test, sending on a `fetch` this file controls.
 *
 * Rebuilt per test rather than once, because `requestedUrls` is what the
 * assertions read and a binding outliving it would keep writing to the old one.
 */
let auth = createSiteAuth(SITE);

const mockApi = (handler: (url: string) => Response = respond) => {
  requestedUrls = [];
  auth = createSiteAuth(SITE, {
    basePath: ORIGIN,
    fetch: (input) => {
      const { url } = input as Request;
      requestedUrls.push(url);

      return Promise.resolve(handler(url));
    },
  });
};

const meRequests = () => requestedUrls.filter((url) => url === ME);

/**
 * Leaves the nav's session read open, the way a page still loading does, and
 * hands back a `resolve` per `me` request so a test can choose which answer
 * lands first. Everything else answers as a successful sign-in.
 *
 * `navRead` swallows its own rejection: cancelling that request is how the
 * mutation stops it answering for the sign-in, and an unhandled rejection from
 * a request the app deliberately abandons would fail the run.
 */
const withSessionReadInFlight = () => {
  const meResponses: Array<(response: Response) => void> = [];

  requestedUrls = [];
  auth = createSiteAuth(SITE, {
    basePath: ORIGIN,
    fetch: (input) => {
      const { url } = input as Request;
      requestedUrls.push(url);

      if (url === ME) {
        return new Promise<Response>((resolve) => meResponses.push(resolve));
      }

      return Promise.resolve(json({ session: {}, user: { id: "user-id" } }));
    },
  });

  const navRead = queryClient
    .fetchQuery(accountQueryOptions(auth))
    .catch(() => null);

  return { navRead, meResponses };
};

/**
 * The app's own caching, since these tests are about whether a cached answer is
 * allowed to stand in for a fresh one — with a zero stale time nothing here
 * would mean anything.
 */
const newQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: { staleTime: 60 * 1000, gcTime: 1000 * 60 * 15, retry: false },
    },
  });

const runMutation = <TData, TVariables>(
  client: QueryClient,
  options: MutationObserverOptions<TData, Error, TVariables>,
  variables: TVariables,
) => new MutationObserver(client, options).mutate(variables);

/**
 * Runs a mutation the way `useMutation` does — with a subscriber attached, and
 * with the per-call callbacks a component passes to `mutate`. React Query drops
 * those callbacks when the observer has no listeners, so a mutation driven
 * without subscribing would never report back.
 */
const runSubscribedMutation = <TData, TVariables>(
  client: QueryClient,
  options: MutationObserverOptions<TData, Error, TVariables>,
  variables: TVariables,
  onSuccess: (data: TData) => void,
) => {
  const observer = new MutationObserver(client, options);
  const unsubscribe = observer.subscribe(() => {});

  return observer.mutate(variables, { onSuccess }).finally(() => unsubscribe());
};

/** Lets React Query's scheduled subscriber notifications run. */
const flushNotifications = () =>
  new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Stands in for the nav: a subscriber that re-renders off the cached session,
 * recording when it hears about a change.
 *
 * Subscribed through `notifyManager.batchCalls`, which is how `useQuery` hands
 * its store callback to React — and the reason a cache write cannot re-render
 * anything until the current task ends. Subscribing the listener raw would make
 * this fire synchronously and measure an ordering React never sees.
 */
const watchAccount = (client: QueryClient, record: () => void) => {
  const observer = new QueryObserver(client, {
    ...accountQueryOptions(auth),
    // Only the cache writes are of interest here, not a fetch on subscribe.
    enabled: false,
  });

  return observer.subscribe(notifyManager.batchCalls(record));
};

let queryClient: QueryClient;

beforeEach(() => {
  signedIn = false;
  queryClient = newQueryClient();
  mockApi();
});

describe("accountQueryOptions", () => {
  it("caches the session under a key of its own per site", async () => {
    signedIn = true;

    await queryClient.fetchQuery(accountQueryOptions(auth));

    expect(queryClient.getQueryData(accountQueryKey(SITE))).toEqual(ada);
    // Another site's visitors are a different session entirely.
    expect(queryClient.getQueryData(accountQueryKey("other"))).toBeUndefined();
  });

  it("serves a second reader from the cache rather than the endpoint", async () => {
    // Every page has a nav, and the nav asks who is signed in; paying for `me`
    // on each of them is what the caching is here to avoid.
    await queryClient.fetchQuery(accountQueryOptions(auth));
    await queryClient.fetchQuery(accountQueryOptions(auth));

    expect(meRequests()).toHaveLength(1);
  });
});

describe("signInMutationOptions", () => {
  it("confirms a login against the endpoint, not the signed-out answer already cached", async () => {
    // The page loaded signed out, so that is what is in the cache. Reusing it
    // here would report a login that worked as one whose session did not stick.
    await queryClient.fetchQuery(accountQueryOptions(auth));
    expect(queryClient.getQueryData(accountQueryKey(SITE))).toBeNull();

    signedIn = true;

    const view = await runMutation(
      queryClient,
      signInMutationOptions(queryClient, auth),
      codeStep,
    );

    expect(view).toEqual({ kind: "close" });
  });

  it("leaves the new session in the cache, so nothing has to re-read it", async () => {
    signedIn = true;

    await runMutation(
      queryClient,
      signInMutationOptions(queryClient, auth),
      codeStep,
    );

    expect(queryClient.getQueryData(accountQueryKey(SITE))).toEqual(ada);
    // The confirmation read is the update; a separate refetch would be a second
    // round-trip for an answer already in hand.
    expect(meRequests()).toHaveLength(1);
  });

  it("tells the caller to close before the new session reaches the nav", async () => {
    // Same hazard as signing out, from the other direction: the confirmation
    // read inside the mutation writes the session to the cache, and the nav
    // re-rendering off it would swap this form for the account menu. The close
    // callback has to be delivered first or the dialog stays open on a visitor
    // who is by then signed in.
    signedIn = true;

    const order: string[] = [];
    const unwatch = watchAccount(queryClient, () => order.push("nav"));

    await runSubscribedMutation(
      queryClient,
      signInMutationOptions(queryClient, auth),
      codeStep,
      () => order.push("dialog closed"),
    );
    await flushNotifications();
    unwatch();

    expect(order[0]).toBe("dialog closed");
    expect(order).toContain("nav");
  });

  it("confirms a login with a read of its own, not one already in flight", async () => {
    // The nav's `me` read is often still outstanding when a visitor submits the
    // form. Asking the cache would be handed that request — sent before the
    // cookie existed — and the signed-out answer it comes back with would
    // report a working login as a session that did not stick.
    const { navRead, meResponses } = withSessionReadInFlight();

    const view = runMutation(
      queryClient,
      signInMutationOptions(queryClient, auth),
      codeStep,
    );

    // Lets the sign-in POST resolve, so its confirmation read goes out.
    await flushNotifications();

    expect(meResponses).toHaveLength(2);

    meResponses[0](noSession());
    meResponses[1](json(ada));

    await expect(view).resolves.toEqual({ kind: "close" });
    expect(queryClient.getQueryData(accountQueryKey(SITE))).toEqual(ada);
    await navRead;
  });

  it("keeps the confirmed session when the nav's earlier read lands after it", async () => {
    // Same two requests the other way round: the stale one answers last. Left
    // to settle into the cache it would overwrite the session just confirmed,
    // and the nav would show a visitor who had just logged in as signed out.
    const { navRead, meResponses } = withSessionReadInFlight();

    const view = runMutation(
      queryClient,
      signInMutationOptions(queryClient, auth),
      codeStep,
    );
    await flushNotifications();

    meResponses[1](json(ada));
    await expect(view).resolves.toEqual({ kind: "close" });

    meResponses[0](noSession());
    await flushNotifications();

    expect(queryClient.getQueryData(accountQueryKey(SITE))).toEqual(ada);
    await navRead;
  });

  it("reports a login whose cookie did not stick rather than closing", async () => {
    // The API set a cookie the browser did not keep, so `me` still says nobody.
    const view = await runMutation(
      queryClient,
      signInMutationOptions(queryClient, auth),
      codeStep,
    );

    expect(view).toEqual({
      kind: "error",
      message: { key: "session_failed" },
    });
  });

  it("names the account as the problem when the session is one this site has no record of", async () => {
    // VenueCMS accounts are shared across every site it hosts. v2 answers 403
    // with `not_on_site` for one signing in here, which is a different thing
    // from a refused cookie and the one the visitor cannot fix. v1 could not
    // tell the two apart, so the form used to guess — and guessed both.
    mockApi((url) =>
      url === ME ? notOnSite() : json({ session: {}, user: { id: "user-id" } }),
    );

    const view = await runMutation(
      queryClient,
      signInMutationOptions(queryClient, auth),
      codeStep,
    );

    expect(view).toEqual({ kind: "error", message: { key: "not_on_site" } });
  });

  it("takes a sign-in at its word when the confirmation read does not get through", async () => {
    // The API answered 200, so it set the cookie; a `me` that fails on the way
    // back proves nothing either way. "Check whether your browser is blocking
    // cookies" would be a guess, and the one it makes is wrong.
    mockApi((url) =>
      url === ME
        ? json({ error: "bad gateway" }, 502)
        : json({ session: {}, user: { id: "user-id" } }),
    );

    const view = await runMutation(
      queryClient,
      signInMutationOptions(queryClient, auth),
      codeStep,
    );

    expect(view).toEqual({ kind: "close" });
    // And nothing is claimed about the session, so the nav's own read settles
    // it rather than inheriting the guess.
    expect(queryClient.getQueryData(accountQueryKey(SITE))).toBeUndefined();
  });

  it("drops the cookie behind a sign-in this site cannot see", async () => {
    // Left in place that cookie is a live session the nav cannot see and the
    // dialog offers no way to sign out of.
    await runMutation(
      queryClient,
      signInMutationOptions(queryClient, auth),
      codeStep,
    );

    expect(requestedUrls).toContain(SIGN_OUT);
  });

  it("leaves a confirmed session alone", async () => {
    signedIn = true;

    await runMutation(
      queryClient,
      signInMutationOptions(queryClient, auth),
      codeStep,
    );

    expect(requestedUrls).not.toContain(SIGN_OUT);
  });

  it("passes a rejection back without going near the session", async () => {
    mockApi((url) =>
      url === ME
        ? noSession()
        : json({ error: "Invalid or expired code" }, 401),
    );

    const view = await runMutation(
      queryClient,
      signInMutationOptions(queryClient, auth),
      codeStep,
    );

    expect(view).toEqual({
      kind: "error",
      message: { key: "invalid_code" },
    });
    // Nothing was signed in, so there is no session to go looking for.
    expect(meRequests()).toHaveLength(0);
    expect(queryClient.getQueryData(accountQueryKey(SITE))).toBeUndefined();
  });

  it("moves on to the code without looking for a session", async () => {
    // Asking for a code signs nobody in, so there is nothing for `me` to say —
    // and asking anyway would sign out a session that is not there.
    mockApi((url) => (url === ME ? noSession() : json({ success: true })));

    const view = await runMutation(
      queryClient,
      signInMutationOptions(queryClient, auth),
      { step: "email" as const, email: codeStep.email },
    );

    expect(view).toEqual({ kind: "step", step: "code" });
    expect(meRequests()).toHaveLength(0);
    expect(requestedUrls).not.toContain(SIGN_OUT);
  });
});

describe("signOutMutationOptions", () => {
  it("clears the cached session without re-reading it", async () => {
    signedIn = true;
    await queryClient.fetchQuery(accountQueryOptions(auth));
    requestedUrls = [];

    await runMutation(
      queryClient,
      signOutMutationOptions(queryClient, auth),
      undefined,
    );

    expect(queryClient.getQueryData(accountQueryKey(SITE))).toBeNull();
    // The response that arrived is the one that cleared the cookie; asking `me`
    // to confirm it would be a round-trip for a known answer.
    expect(meRequests()).toHaveLength(0);
  });

  it("tells the caller it worked before the cleared session reaches the nav", async () => {
    // The dialog closes from the caller's own callback while the nav re-renders
    // off the cache, and React Query drops a `mutate`-level callback once its
    // observer has no listeners. So if the cache write reached the nav first,
    // the menu would come down before the callback was delivered and the
    // visitor would be left signed out on a dialog showing the log-in form.
    signedIn = true;
    await queryClient.fetchQuery(accountQueryOptions(auth));

    const order: string[] = [];
    const unwatch = watchAccount(queryClient, () => order.push("nav"));

    await runSubscribedMutation(
      queryClient,
      signOutMutationOptions(queryClient, auth),
      undefined,
      () => order.push("dialog closed"),
    );
    await flushNotifications();
    unwatch();

    expect(order[0]).toBe("dialog closed");
    expect(order).toContain("nav");
  });

  it("is not undone by a session read that was already in flight", async () => {
    // That read was sent while the session was still live, and React Query
    // writes whatever a request resolves with regardless of what reached the
    // cache meanwhile — so its answer would put the departed visitor's name
    // back in the nav.
    signedIn = true;
    const { navRead, meResponses } = withSessionReadInFlight();

    await runMutation(
      queryClient,
      signOutMutationOptions(queryClient, auth),
      undefined,
    );

    expect(queryClient.getQueryData(accountQueryKey(SITE))).toBeNull();

    meResponses[0](json(ada));
    await flushNotifications();

    expect(queryClient.getQueryData(accountQueryKey(SITE))).toBeNull();
    await navRead;
  });

  it("rejects and keeps the visitor signed in when the API refuses", async () => {
    // Reporting a sign-out that did not happen would leave a live session
    // behind a nav that says there is none.
    signedIn = true;
    await queryClient.fetchQuery(accountQueryOptions(auth));
    mockApi(() => json({ error: "Could not sign out" }, 500));

    await expect(
      runMutation(
        queryClient,
        signOutMutationOptions(queryClient, auth),
        undefined,
      ),
    ).rejects.toThrow("Could not sign out");

    expect(queryClient.getQueryData(accountQueryKey(SITE))).toEqual(ada);
  });
});
