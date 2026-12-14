"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { FormEvent, useState } from "react";

import { Input } from "../ui/Input";
import { useAccount } from "./provider";
import { signInMutationOptions } from "./queries";
import { type SubmitMessage, type SubmitVariables } from "./submit";

type Step = "email" | "code";

/**
 * Signing in by emailed one-time code: the address, then the code sent to it.
 *
 * There is no password, and so no separate sign-up screen either: a site that
 * takes signups creates the account off the same code, and the API will not
 * say which of the two happened.
 */
export const SignInForm = ({
  onSignedIn,
}: {
  /** Closes the dialog once the visitor actually has a session. */
  onSignedIn: () => void;
}) => {
  const t = useTranslations("account");
  const { auth } = useAccount();
  const queryClient = useQueryClient();

  const [step, setStep] = useState<Step>("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");

  const {
    mutate,
    reset,
    data: view,
    isPending,
  } = useMutation(signInMutationOptions(queryClient, auth));

  const error: SubmitMessage | null =
    view?.kind === "error" ? view.message : null;

  /** The API answers in English; anything the template says is translated. */
  const read = (message: SubmitMessage) =>
    "text" in message ? message.text : t(message.key);

  const submit = (variables: SubmitVariables) => {
    mutate(variables, {
      onSuccess: (result) => {
        if (result.kind === "close") {
          onSignedIn();
        } else if (result.kind === "step") {
          // "Send a new one" resolves here too, from the code step it is
          // already on, and whatever is in the field is the code the mail just
          // on its way has invalidated. Left there, the next submit sends a
          // value the visitor never re-entered and is told it is wrong.
          setCode("");
          setStep(result.step);
        }
      },
    });
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    submit(
      step === "email"
        ? { step, email: email.trim() }
        : { step, email: email.trim(), token: code.trim() },
    );
  };

  // A rejection belongs to the step that produced it — "Invalid or expired
  // code" carried back to the address field would read as a refused address.
  const startOver = () => {
    reset();
    setCode("");
    setStep("email");
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
      {error ? (
        <p className="text-sm text-red-600" role="alert">
          {read(error)}
        </p>
      ) : null}

      {step === "email" ? (
        <div className="flex flex-col gap-1">
          <label className="text-sm" htmlFor="account-email">
            {t("email")}
          </label>
          <Input
            id="account-email"
            className="h-10 px-3"
            type="email"
            name="email"
            autoComplete="email"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            aria-describedby="account-email-hint"
            required
          />
          <p className="text-sm text-muted" id="account-email-hint">
            {t("email_hint")}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          <label className="text-sm" htmlFor="account-code">
            {t("code")}
          </label>
          <Input
            id="account-code"
            className="h-10 px-3 tracking-widest"
            type="text"
            name="code"
            inputMode="numeric"
            autoComplete="one-time-code"
            // The API takes digits only and answers anything else with a
            // validation error rather than "wrong code", so a pasted
            // "123 456" is cleaned up here and a short one is stopped by the
            // browser before it is sent.
            pattern="[0-9]{6,10}"
            maxLength={10}
            value={code}
            onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
            aria-describedby="account-code-hint"
            autoFocus
            required
          />
          <p className="text-sm text-muted" id="account-code-hint">
            {t("code_hint", { email: email.trim() })}
          </p>
        </div>
      )}

      <div className="flex items-center justify-between gap-4">
        {step === "email" ? null : (
          <button
            type="button"
            className="text-sm underline"
            onClick={startOver}
          >
            {t("different_email")}
          </button>
        )}
        <button
          type="submit"
          className="ml-auto border border-primary px-4 py-2 text-sm disabled:opacity-50"
          disabled={isPending}
        >
          {step === "email" ? t("send_code") : t("login")}
        </button>
      </div>

      {step === "code" ? (
        <p className="flex items-center justify-between gap-4 border-t border-muted pt-4 text-sm">
          {t("no_code")}
          <button
            type="button"
            className="underline disabled:opacity-50"
            disabled={isPending}
            onClick={() => submit({ step: "email", email: email.trim() })}
          >
            {t("resend_code")}
          </button>
        </p>
      ) : null}
    </form>
  );
};
