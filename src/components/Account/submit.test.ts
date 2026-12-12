/**
 * What each submit of the sign-in form leads to.
 *
 * Signing in is two or three submits — the address, the emailed code, and for
 * some accounts an authenticator code — and only the last one means anyone is
 * signed in. The answers in between are successes that leave the visitor with
 * no usable session, so treating one as the end would close the dialog on
 * somebody who has not finished, and treating one as a failure would tell them
 * a code that worked did not.
 */
import { afterEach, describe, expect, it, vi } from "vitest";

import { resolveSubmit, submitStep } from "./submit";

const email = "someone@example.com";

const jsonResponse = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

const mockFetch = (response: Response) => {
  const fetchMock = vi.fn((_url: string, _init?: RequestInit) =>
    Promise.resolve(response),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

const bodyOf = (fetchMock: ReturnType<typeof mockFetch>) =>
  JSON.parse(String(fetchMock.mock.calls[0][1]?.body));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("submitStep", () => {
  it("asks for a code and moves on, signing nobody in", async () => {
    const fetchMock = mockFetch(jsonResponse({ success: true }));

    expect(await submitStep("sample", { step: "email", email })).toEqual({
      kind: "code-requested",
    });
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v2/sample/public/auth/otp");
  });

  it("never sends a password", async () => {
    const fetchMock = mockFetch(jsonResponse({ success: true }));

    await submitStep("sample", { step: "email", email });

    expect(bodyOf(fetchMock)).toEqual({ email });
  });

  it("passes the refusal back when a code cannot be requested", async () => {
    mockFetch(jsonResponse({ error: "Too many requests" }, 429));

    expect(await submitStep("sample", { step: "email", email })).toEqual({
      kind: "error",
      message: "Too many requests",
    });
  });

  it("reports a session after a good code", async () => {
    const fetchMock = mockFetch(
      jsonResponse({ session: {}, user: { id: "user-id" } }),
    );

    expect(
      await submitStep("sample", { step: "code", email, token: "123456" }),
    ).toEqual({ kind: "signed-in" });
    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/v2/sample/public/auth/otp/verify",
    );
    expect(bodyOf(fetchMock)).toEqual({ email, token: "123456" });
  });

  it("passes the rejection message back for a bad code", async () => {
    mockFetch(jsonResponse({ error: "Invalid or expired code" }, 401));

    expect(
      await submitStep("sample", { step: "code", email, token: "000000" }),
    ).toEqual({ kind: "error", message: "Invalid or expired code" });
  });

  it("holds a good code short of signed in when the account has a second factor", async () => {
    // The emailed code proved the address and nothing more. Calling this
    // signed in would close the dialog on a session the site will not honour.
    mockFetch(
      jsonResponse({
        session: {},
        user: { id: "user-id" },
        mfaRequired: true,
      }),
    );

    expect(
      await submitStep("sample", { step: "code", email, token: "123456" }),
    ).toEqual({ kind: "second-factor-required" });
  });

  it("reports a session once the authenticator code clears", async () => {
    const fetchMock = mockFetch(jsonResponse({ success: true }));

    expect(
      await submitStep("sample", { step: "second-factor", code: "654321" }),
    ).toEqual({ kind: "signed-in" });
    expect(fetchMock.mock.calls[0][0]).toBe(
      "/api/v2/sample/public/auth/mfa/verify",
    );
    expect(bodyOf(fetchMock)).toEqual({ code: "654321" });
  });

  it("passes the rejection message back for a bad authenticator code", async () => {
    mockFetch(jsonResponse({ error: "Invalid code" }, 401));

    expect(
      await submitStep("sample", { step: "second-factor", code: "000000" }),
    ).toEqual({ kind: "error", message: "Invalid code" });
  });
});

describe("resolveSubmit", () => {
  it("closes the dialog when signing in produced a session", () => {
    expect(resolveSubmit({ kind: "signed-in" }, true)).toEqual({
      kind: "close",
    });
  });

  it("explains it rather than closing when the session did not stick", () => {
    // A 200 means the API set the cookie, not that the browser kept it.
    // Closing here would drop the visitor on a nav that still says "Log in".
    expect(resolveSubmit({ kind: "signed-in" }, false)).toEqual({
      kind: "error",
      message: { key: "session_failed" },
    });
  });

  it("moves to the code step without looking for a session", () => {
    expect(resolveSubmit({ kind: "code-requested" }, false)).toEqual({
      kind: "step",
      step: "code",
    });
  });

  it("moves to the authenticator step rather than closing or failing", () => {
    expect(resolveSubmit({ kind: "second-factor-required" }, false)).toEqual({
      kind: "step",
      step: "second-factor",
    });
  });

  it("passes the API's own words through", () => {
    // The API answers in English only; re-wording it would lose the reason.
    expect(
      resolveSubmit(
        { kind: "error", message: "Invalid or expired code" },
        false,
      ),
    ).toEqual({
      kind: "error",
      message: { text: "Invalid or expired code" },
    });
  });

  it("names a translatable message when the API sent none", () => {
    expect(resolveSubmit({ kind: "error", message: null }, false)).toEqual({
      kind: "error",
      message: { key: "request_failed" },
    });
  });
});
