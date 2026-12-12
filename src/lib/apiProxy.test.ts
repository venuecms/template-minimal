/**
 * The proxy's allowlist.
 *
 * Worth pinning rather than reading off the regexes, because both halves have a
 * cost that does not show up until much later: a path this lets through is
 * reachable by any visitor carrying the site's API key and their own VenueCMS
 * session cookie, and a path it refuses is a client-side call that 404s.
 */
import { describe, expect, it } from "vitest";

import { isProxiedApiPath } from "./apiProxy";

describe("isProxiedApiPath", () => {
  it.each([
    "/api/v2/sample/public/auth/otp",
    "/api/v2/sample/public/auth/otp/verify",
    "/api/v2/sample/public/auth/mfa/verify",
    "/api/v2/sample/public/auth/signout",
    "/api/v1/sample/public/me",
  ])("forwards %s, which the template calls from the browser", (path) => {
    expect(isProxiedApiPath(path)).toBe(true);
  });

  it("forwards the rest of the public API, for a site adding its own calls", () => {
    expect(isProxiedApiPath("/api/v2/sample/public/events")).toBe(true);
    expect(isProxiedApiPath("/api/v3/sample/public/events")).toBe(true);
  });

  it.each([
    // The reason the list exists: these resolve a dashboard session, and since
    // logging in puts one on this origin the rewrite would forward it.
    "/api/v2/sample/backend/memberships",
    "/api/v2/sample/backend/media/abc/share",
    // Nor should the platform's own app routes be reachable through a site.
    "/api/auth/signout",
    "/api/auth/otp",
    // Signing in is by emailed code, so there is no password to reset.
    "/api/auth/resetPassword",
    "/api/openapi.json",
  ])("refuses %s", (path) => {
    expect(isProxiedApiPath(path)).toBe(false);
  });

  it("refuses a backend path with `public` somewhere else in it", () => {
    // `public` has to be the segment after the site key, not anywhere in the
    // path, or the list is decoration.
    expect(isProxiedApiPath("/api/v2/sample/backend/public/memberships")).toBe(
      false,
    );
  });

  it("is given an already-normalised path, so traversal cannot walk out", () => {
    // Worth stating because it is the premise this list rests on rather than
    // anything the list does: `new URL(request.url).pathname` in the proxy
    // collapses dot segments before they are matched, so a path that reads as
    // public and resolves somewhere else never gets here in that form.
    const traversal = "/api/v2/sample/public/../backend/memberships";

    expect(new URL(`https://site.test${traversal}`).pathname).toBe(
      "/api/v2/sample/backend/memberships",
    );
    expect(isProxiedApiPath("/api/v2/sample/backend/memberships")).toBe(false);
  });
});
