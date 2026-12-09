/**
 * What the account control calls itself.
 *
 * Pulled out of the component because the interesting part is not the strings
 * but which state wins, and the two labels are read in the same glance: a rule
 * applied to the trigger and forgotten on the dialog title shows up as the two
 * disagreeing — a header reading "Log in" over a visitor's own name.
 *
 * Each returns either a name to show as-is or a key into the `account`
 * dictionary, so nothing here needs the translator.
 */
import type { Account } from "@/lib/auth";

/** Which of the signed-out screens the dialog is on. */
export type Mode = "login" | "signup" | "reset";

type LabelKey = "account" | "login" | "signup" | "reset_password";

export type Label = { name: string } | { key: LabelKey };

/**
 * The visitor's own label, or null when there is no session to name.
 *
 * Signing up through the site names the account after the address it was
 * created with, so this is often an email; a site whose members were set up in
 * VenueCMS has real names. Either way an account with no name at all still gets
 * a label rather than leaving an empty button behind.
 */
const signedInLabel = (account: Account | null): Label | null => {
  if (!account) {
    return null;
  }

  return account.name ? { name: account.name } : { key: "account" };
};

/**
 * The nav button. Generic until the session is known, because naming the
 * log-in screen first would flash the wrong state at someone already signed in.
 *
 * Deliberately not mode-aware: the dialog's screen is behind this button, and
 * having the nav follow it would relabel the trigger under the visitor's cursor.
 */
export const triggerLabel = ({
  account,
  isLoading,
}: {
  account: Account | null;
  isLoading: boolean;
}): Label =>
  isLoading ? { key: "account" } : (signedInLabel(account) ?? { key: "login" });

/** The dialog's heading: the screen it is showing, once there is one to name. */
export const dialogTitle = ({
  account,
  isLoading,
  mode,
}: {
  account: Account | null;
  isLoading: boolean;
  mode: Mode;
}): Label => {
  // Same reason the trigger waits, and it has to be the same answer: "Log in"
  // above a dialog about to show someone's account is the wrong state, briefly.
  if (isLoading) {
    return { key: "account" };
  }

  return (
    signedInLabel(account) ??
    (mode === "signup"
      ? { key: "signup" }
      : mode === "reset"
        ? { key: "reset_password" }
        : { key: "login" })
  );
};

/** Resolves a label against the `account` dictionary. */
export const readLabel = (label: Label, t: (key: LabelKey) => string) =>
  "name" in label ? label.name : t(label.key);
