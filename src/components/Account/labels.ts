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

type LabelKey = "account" | "login";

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
 * Deliberately blind to the dialog: which step of signing in it is on is behind
 * this button, and having the nav follow it would relabel the trigger under the
 * visitor's cursor.
 */
export const triggerLabel = ({
  account,
  isLoading,
}: {
  account: Account | null;
  isLoading: boolean;
}): Label =>
  isLoading ? { key: "account" } : (signedInLabel(account) ?? { key: "login" });

/**
 * The dialog's heading. Signed out there is one screen to name — signing in is
 * by emailed code, so there is no separate sign-up or reset to title.
 */
export const dialogTitle = ({
  account,
  isLoading,
}: {
  account: Account | null;
  isLoading: boolean;
}): Label => {
  // Same reason the trigger waits, and it has to be the same answer: "Log in"
  // above a dialog about to show someone's account is the wrong state, briefly.
  if (isLoading) {
    return { key: "account" };
  }

  return signedInLabel(account) ?? { key: "login" };
};

/** Resolves a label against the `account` dictionary. */
export const readLabel = (label: Label, t: (key: LabelKey) => string) =>
  "name" in label ? label.name : t(label.key);
