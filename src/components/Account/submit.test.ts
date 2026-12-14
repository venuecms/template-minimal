/**
 * What each submit of the sign-in form leads to.
 *
 * Signing in is two submits — the address, then the emailed code — and only the
 * second means anyone is signed in. The answer in between is a success that
 * leaves the visitor with no session, so treating it as the end would close the
 * dialog on somebody who has not finished, and treating it as a failure would
 * tell them a code that worked did not.
 *
 * The other half of this is which refusal the form shows. The SDK reports a
 * reason alongside the API's message, and the two reasons a visitor is expected
 * to hit are the ones that have to come back translated rather than in the API's
 * English.
 */
import type { AuthFailure } from "@venuecms/sdk-next/auth";
import { describe, expect, it } from "vitest";

import { createSiteAuth } from "@/lib/auth";

import { resolveSubmit, submitStep } from "./submit";

const email = "someone@example.com";
const ORIGIN = "https://site.test";

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

let requests: Request[] = [];

const authWith = (response: Response) => {
  requests = [];

  return createSiteAuth("sample", {
    basePath: ORIGIN,
    fetch: (input) => {
      requests.push(input as Request);

      return Promise.resolve(response.clone());
    },
  });
};

const bodyOf = async () =>
  JSON.parse(await requests[0].clone().text()) as unknown;

const failure = (overrides: Partial<AuthFailure> = {}): AuthFailure => ({
  ok: false,
  reason: "unexpected",
  status: 500,
  error: null,
  ...overrides,
});

describe("submitStep", () => {
  it("asks for a code and moves on, signing nobody in", async () => {
    const auth = authWith(json({ success: true }));

    expect(await submitStep(auth, { step: "email", email })).toEqual({
      kind: "code-requested",
    });
    expect(requests[0].url).toBe(`${ORIGIN}/api/v2/sample/public/auth/otp`);
  });

  it("never sends a password", async () => {
    const auth = authWith(json({ success: true }));

    await submitStep(auth, { step: "email", email });

    expect(await bodyOf()).toEqual({ email });
  });

  it("passes the refusal back when a code cannot be requested", async () => {
    const auth = authWith(json({ error: "Too many requests" }, 429));

    expect(await submitStep(auth, { step: "email", email })).toEqual({
      kind: "error",
      failure: expect.objectContaining({
        reason: "rate_limited",
        error: "Too many requests",
      }),
    });
  });

  it("reports a session after a good code", async () => {
    const auth = authWith(json({ session: {}, user: { id: "user-id" } }));

    expect(
      await submitStep(auth, { step: "code", email, token: "123456" }),
    ).toEqual({ kind: "signed-in" });
    expect(requests[0].url).toBe(
      `${ORIGIN}/api/v2/sample/public/auth/otp/verify`,
    );
    expect(await bodyOf()).toEqual({ email, token: "123456" });
  });

  it("passes the rejection back for a bad code", async () => {
    const auth = authWith(json({ error: "Invalid or expired code" }, 401));

    expect(
      await submitStep(auth, { step: "code", email, token: "000000" }),
    ).toEqual({
      kind: "error",
      failure: expect.objectContaining({ reason: "invalid_code" }),
    });
  });
});

describe("resolveSubmit", () => {
  it("closes the dialog when signing in produced a session", () => {
    expect(
      resolveSubmit({ kind: "signed-in", confirmation: "confirmed" }),
    ).toEqual({ kind: "close" });
  });

  it("blames the browser when the cookie did not stick", () => {
    // A 200 means the API set the cookie, not that the browser kept it.
    // Closing here would drop the visitor on a nav that still says "Log in".
    expect(
      resolveSubmit({ kind: "signed-in", confirmation: "no_session" }),
    ).toEqual({ kind: "error", message: { key: "session_failed" } });
  });

  it("says so rather than blaming the browser for an account from another site", () => {
    // The cookie stuck and the session is live; the account simply has no record
    // here. Sending this visitor after their cookie settings is sending them
    // after something that is not wrong, and nothing they change will help.
    expect(
      resolveSubmit({ kind: "signed-in", confirmation: "not_on_site" }),
    ).toEqual({ kind: "error", message: { key: "not_on_site" } });
  });

  it("moves to the code step without looking for a session", () => {
    expect(resolveSubmit({ kind: "code-requested" })).toEqual({
      kind: "step",
      step: "code",
    });
  });

  it("translates a mistyped code rather than passing the API's English on", () => {
    // The one refusal a visitor is most likely to see, and the one they can act
    // on — so it is read in their own language.
    expect(
      resolveSubmit({
        kind: "error",
        failure: failure({
          reason: "invalid_code",
          status: 401,
          error: "Invalid or expired code",
        }),
      }),
    ).toEqual({ kind: "error", message: { key: "invalid_code" } });
  });

  it("translates being rate limited", () => {
    expect(
      resolveSubmit({
        kind: "error",
        failure: failure({
          reason: "rate_limited",
          status: 429,
          error: "Too many requests",
        }),
      }),
    ).toEqual({ kind: "error", message: { key: "too_many_attempts" } });
  });

  it("passes the API's own words through for anything else", () => {
    // An unexpected refusal says more in the API's words than a generic line
    // would, even in English.
    expect(
      resolveSubmit({
        kind: "error",
        failure: failure({
          reason: "rejected",
          status: 400,
          error: "That email address is not valid",
        }),
      }),
    ).toEqual({
      kind: "error",
      message: { text: "That email address is not valid" },
    });
  });

  it("names a translatable message when the API sent none", () => {
    // A dropped connection, or a body the API did not fill in.
    expect(
      resolveSubmit({
        kind: "error",
        failure: failure({ reason: "network", status: 0 }),
      }),
    ).toEqual({ kind: "error", message: { key: "request_failed" } });
  });
});
