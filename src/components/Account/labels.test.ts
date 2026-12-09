/**
 * The two labels, and the states where they have to agree.
 */
import { describe, expect, it } from "vitest";

import type { Account } from "@/lib/auth";

import { type Mode, dialogTitle, readLabel, triggerLabel } from "./labels";

const ada: Account = { name: "Ada Lovelace", roles: [{ name: "member" }] };
/** Public signup names the account after the address it was created with. */
const signedUp: Account = { name: "someone@example.com", roles: [] };
const nameless: Account = { name: "", roles: [{ name: "member" }] };

const modes: Mode[] = ["login", "signup", "reset"];

describe("triggerLabel", () => {
  it("names the signed-in visitor", () => {
    expect(triggerLabel({ account: ada, isLoading: false })).toEqual({
      name: "Ada Lovelace",
    });
    expect(triggerLabel({ account: signedUp, isLoading: false })).toEqual({
      name: "someone@example.com",
    });
  });

  it("falls back to the generic label for an account with no name", () => {
    expect(triggerLabel({ account: nameless, isLoading: false })).toEqual({
      key: "account",
    });
  });

  it("offers the log-in screen once there is known to be no session", () => {
    expect(triggerLabel({ account: null, isLoading: false })).toEqual({
      key: "login",
    });
  });

  it("stays generic until the session is known", () => {
    // "Log in" here would flash the wrong state at someone already signed in.
    expect(triggerLabel({ account: ada, isLoading: true })).toEqual({
      key: "account",
    });
    expect(triggerLabel({ account: null, isLoading: true })).toEqual({
      key: "account",
    });
  });
});

describe("dialogTitle", () => {
  it.each(modes)("names the signed-in visitor, whatever mode (%s)", (mode) => {
    // The mode is where the dialog would go next if there were no session; it
    // has nothing to say while there is one.
    expect(dialogTitle({ account: ada, isLoading: false, mode })).toEqual({
      name: "Ada Lovelace",
    });
  });

  it("names the screen it is showing when there is no session", () => {
    const signedOut = { account: null, isLoading: false };

    expect(dialogTitle({ ...signedOut, mode: "login" })).toEqual({
      key: "login",
    });
    expect(dialogTitle({ ...signedOut, mode: "signup" })).toEqual({
      key: "signup",
    });
    expect(dialogTitle({ ...signedOut, mode: "reset" })).toEqual({
      key: "reset_password",
    });
  });

  it.each(modes)("stays generic until the session is known (%s)", (mode) => {
    // The body is a "loading" line at this point, so a heading of "Log in" over
    // it would announce a screen that may never be shown.
    expect(dialogTitle({ account: ada, isLoading: true, mode })).toEqual({
      key: "account",
    });
  });

  it("agrees with the trigger while the session is unknown", () => {
    // The pair are read in one glance, so they cannot disagree about whether
    // there is a session yet.
    for (const account of [ada, nameless, null]) {
      expect(dialogTitle({ account, isLoading: true, mode: "login" })).toEqual(
        triggerLabel({ account, isLoading: true }),
      );
    }
  });
});

describe("readLabel", () => {
  const t = (key: string) => `translated:${key}`;

  it("shows a name as it is and translates a key", () => {
    expect(readLabel({ name: "Ada Lovelace" }, t)).toBe("Ada Lovelace");
    expect(readLabel({ key: "login" }, t)).toBe("translated:login");
  });
});
