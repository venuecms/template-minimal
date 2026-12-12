import { requestCode, verifyCode, verifySecondFactor } from "@/lib/auth";

/**
 * One submit of the sign-in form. Signing in takes two of these, or three for
 * an account with an authenticator app: the address, the code emailed to it,
 * and then the authenticator's own code.
 */
export type SubmitVariables =
  | { step: "email"; email: string }
  | { step: "code"; email: string; token: string }
  | { step: "second-factor"; code: string };

/** The steps a submit can move the form on to. */
export type NextStep = "code" | "second-factor";

/**
 * What the form should do next. Only the last of these means anyone is signed
 * in: a code that was asked for, and a code that was right but is not yet enough,
 * are both ordinary answers that leave the visitor without a session.
 */
export type SubmitOutcome =
  /** `message` is null when the API sent none; the form translates one. */
  | { kind: "error"; message: string | null }
  /** Asked for, not necessarily sent: the API answers every address alike. */
  | { kind: "code-requested" }
  | { kind: "second-factor-required" }
  | { kind: "signed-in" };

const failed = (error: string | null): SubmitOutcome => ({
  kind: "error",
  message: error,
});

export const submitStep = async (
  siteKey: string,
  variables: SubmitVariables,
): Promise<SubmitOutcome> => {
  if (variables.step === "email") {
    const result = await requestCode(siteKey, { email: variables.email });

    return result.ok ? { kind: "code-requested" } : failed(result.error);
  }

  if (variables.step === "code") {
    const result = await verifyCode(siteKey, {
      email: variables.email,
      token: variables.token,
    });

    if (!result.ok) {
      return failed(result.error);
    }

    // The emailed code proved the address. An account with an authenticator
    // enrolled has a session at this point, but not one the site will honour.
    return result.data.mfaRequired
      ? { kind: "second-factor-required" }
      : { kind: "signed-in" };
  }

  const result = await verifySecondFactor(siteKey, { code: variables.code });

  return result.ok ? { kind: "signed-in" } : failed(result.error);
};

/**
 * Either the API's own words or a key into the `account` dictionary. The API
 * answers in English only, so its message is passed through as-is; everything
 * the template says for itself stays translatable.
 */
export type SubmitMessage =
  | { text: string }
  | { key: "request_failed" | "session_failed" };

/** What the form shows once a submit has resolved. */
export type SubmitView =
  | { kind: "close" }
  | { kind: "step"; step: NextStep }
  | { kind: "error"; message: SubmitMessage };

/**
 * Turns a submit outcome into what the form does, given whether re-reading the
 * session actually found one.
 *
 * `hasSession` is the point of this: a 200 means the API signed someone in, not
 * that this site can see them. Closing the dialog without one would drop the
 * visitor back on a nav that still offers to log them in with nothing said
 * about why — which happens both when the browser refused the cookie and when
 * the account is one of the API's but has no record on this site.
 */
export const resolveSubmit = (
  outcome: SubmitOutcome,
  hasSession: boolean,
): SubmitView => {
  if (outcome.kind === "error") {
    return {
      kind: "error",
      message: outcome.message
        ? { text: outcome.message }
        : { key: "request_failed" },
    };
  }

  // Nothing is signed in yet on either of these, so there is no session to
  // look for — the form just moves on to the step that asks for the next code.
  if (outcome.kind === "code-requested") {
    return { kind: "step", step: "code" };
  }

  if (outcome.kind === "second-factor-required") {
    return { kind: "step", step: "second-factor" };
  }

  return hasSession
    ? { kind: "close" }
    : { kind: "error", message: { key: "session_failed" } };
};
