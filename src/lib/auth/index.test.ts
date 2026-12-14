/**
 * What the SDK's auth calls go out as, and what a session read comes back as.
 *
 * The calls themselves are the SDK's to get right and are tested there; what is
 * worth holding still here is the part this template is responsible for — that
 * these go to the site's own origin with no API key on them, which is what lets
 * the session cookie land on this domain, and that `readAccount` keeps the
 * difference between "nobody is signed in" and "nobody answered".
 */
import { describe, expect, it } from "vitest";

import { createSiteAuth, readAccount } from "./index";

const SITE = "sample";
/**
 * Stands in for the origin the template is served from. The SDK's default is a
 * relative path, which a browser resolves against the current page and Node
 * cannot resolve at all, so these tests name one.
 */
const ORIGIN = "https://site.test";

const ada = {
  name: "Ada Lovelace",
  roles: [{ id: "role-id", name: "member", access: { events: 1 } }],
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

/** The requests the SDK sent, in order. */
let requests: Request[] = [];

const authWith = (respond: (request: Request) => Response) => {
  requests = [];

  return createSiteAuth(SITE, {
    basePath: ORIGIN,
    fetch: (input) => {
      const request = input as Request;
      requests.push(request);

      return Promise.resolve(respond(request));
    },
  });
};

const lastBody = async () =>
  JSON.parse(await requests[requests.length - 1].clone().text()) as unknown;

describe("createSiteAuth", () => {
  it("sends each call to this site's own public auth path", async () => {
    const auth = authWith(() => json({ success: true }));

    await auth.requestOtp({ email: "someone@example.com" });
    await auth.verifyOtp({ email: "someone@example.com", token: "123456" });
    await auth.signOut();

    expect(requests.map((request) => request.url)).toEqual([
      `${ORIGIN}/api/v2/${SITE}/public/auth/otp`,
      `${ORIGIN}/api/v2/${SITE}/public/auth/otp/verify`,
      `${ORIGIN}/api/v2/${SITE}/public/auth/signout`,
    ]);
  });

  it("reads the session from v2, not the v1 endpoint this replaced", async () => {
    // v2 `me` is what distinguishes "no session" from "a session with no record
    // on this site"; v1 answered 200 with an empty list to both.
    const auth = authWith(() => json(ada));

    await auth.getSession();

    expect(requests[0].url).toBe(`${ORIGIN}/api/v2/${SITE}/public/auth/me`);
  });

  it("never sends a password, or this site's API key", async () => {
    // The key is a server-side secret: the proxy adds it on the way through, and
    // a call that carried one from the browser would be handing it to every
    // visitor. Signing in is by emailed code, so there is no password either.
    const auth = authWith(() => json({ success: true }));

    await auth.requestOtp({ email: "someone@example.com" });

    expect(await lastBody()).toEqual({ email: "someone@example.com" });
    expect(requests[0].headers.get("Authorization")).toBeNull();
  });

  it("never serves a session read from a cache", async () => {
    // Whose session this is depends on a cookie, so a cached copy could report
    // the previous visitor — including after they signed out.
    const auth = authWith(() => json(ada));

    await auth.getSession();

    expect(requests[0].cache).toBe("no-store");
  });
});

describe("readAccount", () => {
  it("answers the signed-in visitor", async () => {
    const auth = authWith(() => json(ada));

    expect(await readAccount(auth)).toEqual(ada);
  });

  it("answers null when nobody is signed in", async () => {
    const auth = authWith(() =>
      json({ error: "Unauthorized", reason: "no_session" }, 401),
    );

    expect(await readAccount(auth)).toBeNull();
  });

  it("answers null for a session this site has no record of", async () => {
    // The visitor holds a session the API honours, for an account belonging to
    // another of the sites it hosts. There is no account to name here, so the
    // nav offers the log-in form the same way it does to a stranger.
    const auth = authWith(() =>
      json({ error: "Forbidden", reason: "not_on_site" }, 403),
    );

    expect(await readAccount(auth)).toBeNull();
  });

  it("rejects rather than reporting nobody when the read fails", async () => {
    // Answering null here would show a visitor who is signed in a nav that
    // offers to log them in, and one who just signed in a browser that refused
    // their cookie.
    const auth = authWith(() => json({ error: "unavailable" }, 503));

    await expect(readAccount(auth)).rejects.toThrow("unavailable");
  });

  it("rejects when a 200 is not a session record", async () => {
    // `{"error":"Not Found"}` is an object too. Defaulting the fields it does
    // not have would turn it into a signed-in visitor with no name and no roles.
    const auth = authWith(() => json({ error: "Not Found" }));

    await expect(readAccount(auth)).rejects.toThrow();
  });
});
