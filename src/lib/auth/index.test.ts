/**
 * The auth calls, pinned at the network boundary.
 *
 * Everything here is a thin wrapper over `fetch`, so what is worth holding still
 * is the part a caller cannot see: which URL each one hits, what goes in the
 * body — never a password — and how a failure turns into something the form
 * can render. The paths matter because they are relative on purpose: `src/proxy.ts`
 * only rewrites `/api/*`, and only a rewrite keeps the session cookie on this
 * site's origin.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  getAccount,
  requestCode,
  signOut,
  verifyCode,
  verifySecondFactor,
} from "./index";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const mockFetch = (response: Response) => {
  const fetchMock = vi.fn(() => Promise.resolve(response));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

/** A `fetch` that rejects the way an offline browser does. */
const mockOffline = () =>
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
  );

/** The (url, init) pair the code under test handed to `fetch`. */
const requestOf = (fetchMock: ReturnType<typeof mockFetch>) => {
  const [url, init] = fetchMock.mock.calls[0] as unknown as [
    string,
    RequestInit | undefined,
  ];
  return { url, init };
};

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("requestCode", () => {
  it("posts the address to the site-scoped v2 endpoint", async () => {
    const fetchMock = mockFetch(jsonResponse({ success: true }));

    const result = await requestCode("sample", {
      email: "someone@example.com",
    });

    const { url, init } = requestOf(fetchMock);
    expect(url).toBe("/api/v2/sample/public/auth/otp");
    expect(init?.method).toBe("POST");
    // The address and nothing else: there is no password to send, and whether
    // an unknown address may sign up is the site's setting, not the form's.
    expect(JSON.parse(String(init?.body))).toEqual({
      email: "someone@example.com",
    });
    expect(result).toEqual({ ok: true, data: { success: true } });
  });

  it("surfaces the API's message when it will not take the request", async () => {
    mockFetch(jsonResponse({ error: "Too many requests" }, 429));

    expect(
      await requestCode("sample", { email: "someone@example.com" }),
    ).toEqual({ ok: false, error: "Too many requests" });
  });
});

describe("verifyCode", () => {
  const attempt = { email: "someone@example.com", token: "123456" };

  it("posts the code with the address it was sent to", async () => {
    const fetchMock = mockFetch(
      jsonResponse({
        session: { access_token: "a", refresh_token: "r" },
        user: { id: "user-id", email: "someone@example.com" },
      }),
    );

    const result = await verifyCode("sample", attempt);

    const { url, init } = requestOf(fetchMock);
    expect(url).toBe("/api/v2/sample/public/auth/otp/verify");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual(attempt);
    expect(result).toEqual({
      ok: true,
      data: expect.objectContaining({
        user: { id: "user-id", email: "someone@example.com" },
      }),
    });
  });

  it("surfaces the API's message on a rejected code", async () => {
    mockFetch(jsonResponse({ error: "Invalid or expired code" }, 401));

    expect(await verifyCode("sample", attempt)).toEqual({
      ok: false,
      error: "Invalid or expired code",
    });
  });

  it("reports a failure with no message when the body is not JSON", async () => {
    // A gateway between the browser and the API can answer with HTML. There is
    // no message to show, and inventing an English one here would bypass the
    // dictionaries — so the form is told to supply its own.
    mockFetch(new Response("<html>nope</html>", { status: 502 }));

    expect(await verifyCode("sample", attempt)).toEqual({
      ok: false,
      error: null,
    });
  });

  it("returns a failure rather than throwing when the request never lands", async () => {
    // A dropped connection is one of the outcomes the form renders, and the
    // mutation above this reserves its error state for an API that refused.
    // Rejecting here would make the two indistinguishable.
    mockOffline();

    expect(await verifyCode("sample", attempt)).toEqual({
      ok: false,
      error: null,
    });
  });

  it("treats an empty success body as a success", async () => {
    // Only the status says whether the call worked; a 2xx with nothing in it
    // must not be reported to the visitor as a failure.
    mockFetch(new Response(null, { status: 204 }));

    expect(await signOut("sample")).toEqual({ ok: true, data: {} });
  });

  it("escapes the site key into the path", async () => {
    const fetchMock = mockFetch(jsonResponse({ session: {}, user: {} }));

    await verifyCode("a site", attempt);

    expect(requestOf(fetchMock).url).toBe(
      "/api/v2/a%20site/public/auth/otp/verify",
    );
  });
});

describe("verifySecondFactor", () => {
  it("posts the authenticator code and nothing that names a factor", async () => {
    // Which factor the code answers is read off the session server-side; a
    // factor id supplied by the browser would be one more thing to trust.
    const fetchMock = mockFetch(jsonResponse({ success: true }));

    const result = await verifySecondFactor("sample", { code: "654321" });

    const { url, init } = requestOf(fetchMock);
    expect(url).toBe("/api/v2/sample/public/auth/mfa/verify");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({ code: "654321" });
    expect(result.ok).toBe(true);
  });

  it("surfaces the API's message on a rejected code", async () => {
    mockFetch(jsonResponse({ error: "Invalid code" }, 401));

    expect(await verifySecondFactor("sample", { code: "000000" })).toEqual({
      ok: false,
      error: "Invalid code",
    });
  });
});

describe("signOut", () => {
  it("posts to the signout endpoint with no credentials", async () => {
    const fetchMock = mockFetch(jsonResponse({ success: true }));

    const result = await signOut("sample");

    const { url, init } = requestOf(fetchMock);
    expect(url).toBe("/api/v2/sample/public/auth/signout");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({});
    expect(result).toEqual({ ok: true, data: { success: true } });
  });
});

describe("getAccount", () => {
  it("reads the first record out of the me endpoint", async () => {
    const fetchMock = mockFetch(
      jsonResponse({
        records: [{ name: "Ada", roles: [{ name: "member" }] }],
      }),
    );

    const account = await getAccount("sample");

    expect(requestOf(fetchMock).url).toBe("/api/v1/sample/public/me");
    expect(account).toEqual({ name: "Ada", roles: [{ name: "member" }] });
  });

  it("reports no account when the visitor has no session", async () => {
    // The endpoint answers 200 with an empty list rather than a 401, so an empty
    // `records` is the signed-out signal.
    mockFetch(jsonResponse({ records: [] }));

    expect(await getAccount("sample")).toBeNull();
  });

  it("rejects rather than reporting no account when the request fails", async () => {
    // Unlike the calls above, this one's failure is not an answer: reported as
    // a null it would be acted on as a visitor who is signed out, and a
    // sign-in confirmed against it would be shown as a refused cookie.
    mockFetch(jsonResponse({ error: "boom" }, 500));

    await expect(getAccount("sample")).rejects.toThrow("500");
  });

  it("rejects when the endpoint answers with something unrecognisable", async () => {
    // Same reason: a body with no `records` in it says nothing about whether
    // this visitor has a session.
    mockFetch(jsonResponse({ unexpected: true }));

    await expect(getAccount("sample")).rejects.toThrow();
  });

  it("defaults roles so callers can list them unconditionally", async () => {
    mockFetch(jsonResponse({ records: [{ name: "Ada" }] }));

    expect(await getAccount("sample")).toEqual({ name: "Ada", roles: [] });
  });

  it("still reports an account when the record has no name", async () => {
    // Signing up through the site sets no name, and reading that as "no
    // session" would leave the visitor permanently unable to appear logged in.
    mockFetch(jsonResponse({ records: [{ roles: [{ name: "member" }] }] }));

    expect(await getAccount("sample")).toEqual({
      name: "",
      roles: [{ name: "member" }],
    });
  });

  it("rejects when the request never lands", async () => {
    mockOffline();

    await expect(getAccount("sample")).rejects.toThrow();
  });

  it("does not let a cached copy answer for the session", async () => {
    // Which visitor this is comes from a cookie, so a reused response could
    // report someone who has since signed out.
    const fetchMock = mockFetch(jsonResponse({ records: [] }));

    await getAccount("sample");

    expect(requestOf(fetchMock).init).toMatchObject({ cache: "no-store" });
  });
});
