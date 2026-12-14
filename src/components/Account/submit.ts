import type { AuthFailure } from "@venuecms/sdk-next/auth";

import type { NoAccountReason, SiteAuth } from "@/lib/auth";

/**
 * One submit of the sign-in form. Signing in takes two of these: the address,
 * and the code emailed to it.
 */
export type SubmitVariables =
  | { step: "email"; email: string }
  | { step: "code"; email: string; token: string };

/** The steps a submit can move the form on to. */
export type NextStep = "code";

/**
 * What a submit answered with. Only the last of these means anyone is signed
 * in: a code that was asked for is an ordinary answer that leaves the visitor
 * without a session.
 */
export type SubmitOutcome =
  /** The SDK's refusal, which carries why as well as what the API said. */
  | { kind: "error"; failure: AuthFailure }
  /** Asked for, not necessarily sent: the API answers every address alike. */
  | { kind: "code-requested" }
  | { kind: "signed-in" };

export const submitStep = async (
  auth: SiteAuth,
  variables: SubmitVariables,
): Promise<SubmitOutcome> => {
  if (variables.step === "email") {
    const result = await auth.requestOtp({ email: variables.email });

    return result.ok
      ? { kind: "code-requested" }
      : { kind: "error", failure: result };
  }

  const result = await auth.verifyOtp({
    email: variables.email,
    token: variables.token,
  });

  return result.ok ? { kind: "signed-in" } : { kind: "error", failure: result };
};

/**
 * Whether a sign-in the API accepted actually left this site with a session,
 * and when it did not, which of the two reasons it was.
 */
export type SessionConfirmation = "confirmed" | NoAccountReason;

/**
 * A submit resolved as far as it can be, which for the one outcome that signs
 * somebody in means after the session has been checked.
 *
 * The check is part of the outcome rather than a second argument because it is
 * only ever meaningful for `signed-in` — the other two sign nobody in, so there
 * is nothing to confirm and no value to pass.
 */
export type SubmitResult =
  | Exclude<SubmitOutcome, { kind: "signed-in" }>
  | { kind: "signed-in"; confirmation: SessionConfirmation };

/**
 * Either the API's own words or a key into the `account` dictionary. The API
 * answers in English only, so its message is passed through where it is the
 * most specific thing available; everything the template says for itself stays
 * translatable.
 */
export type SubmitMessage =
  | { text: string }
  | {
      key:
        | "invalid_code"
        | "too_many_attempts"
        | "request_failed"
        | "session_failed"
        | "not_on_site";
    };

/** What the form shows once a submit has resolved. */
export type SubmitView =
  | { kind: "close" }
  | { kind: "step"; step: NextStep }
  | { kind: "error"; message: SubmitMessage };

/**
 * Turns a refusal into something to show.
 *
 * Two of the SDK's reasons are translated rather than passed through, and they
 * are the two a visitor is actually expected to hit: a mistyped or expired code,
 * and too many tries. Those are refusals of the visitor's own doing, which they
 * should read in their own language. The rest keep the API's message, which says
 * more about an unexpected refusal than a generic line would, and fall back to a
 * translated one where it sent none — a dropped connection, or a body the API
 * did not fill in.
 */
const readFailure = ({ reason, error }: AuthFailure): SubmitMessage => {
  if (reason === "invalid_code") {
    return { key: "invalid_code" };
  }

  if (reason === "rate_limited") {
    return { key: "too_many_attempts" };
  }

  return error ? { text: error } : { key: "request_failed" };
};

/**
 * Turns a resolved submit into what the form does.
 *
 * The confirmation is the point of this: a 200 means the API signed someone in,
 * not that this site can see them. Closing the dialog without a session would
 * drop the visitor back on a nav that still offers to log them in with nothing
 * said about why — and the two reasons it can happen need different things said.
 * A cookie the browser refused is the visitor's to fix; an account with no
 * record on this site is not, and telling them to check their cookie settings
 * sends them after the wrong thing.
 */
export const resolveSubmit = (result: SubmitResult): SubmitView => {
  if (result.kind === "error") {
    return { kind: "error", message: readFailure(result.failure) };
  }

  // Nothing is signed in yet, so there is no session to look for — the form
  // just moves on to the step that asks for the code.
  if (result.kind === "code-requested") {
    return { kind: "step", step: "code" };
  }

  if (result.confirmation === "confirmed") {
    return { kind: "close" };
  }

  return {
    kind: "error",
    message: {
      key:
        result.confirmation === "not_on_site"
          ? "not_on_site"
          : "session_failed",
    },
  };
};
