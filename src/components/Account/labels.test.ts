/**
 * The two labels, and the states where they have to agree.
 */
import { describe, expect, it } from "vitest";

import type { Account } from "@/lib/auth";

import { dialogTitle, readLabel, triggerLabel } from "./labels";

const member = { id: "role-id", name: "member", access: {} };

const ada: Account = { name: "Ada Lovelace", roles: [member] };
/** Public signup names the account after the address it was created with. */
const signedUp: Account = { name: "someone@example.com", roles: [] };
/** The API declares `name` nullable, and sends an empty one too. */
const nameless: Account = { name: null, roles: [member] };
const blank: Account = { name: "", roles: [member] };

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
    expect(triggerLabel({ account: blank, isLoading: false })).toEqual({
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
  it("names the signed-in visitor", () => {
    expect(dialogTitle({ account: ada, isLoading: false })).toEqual({
      name: "Ada Lovelace",
    });
  });

  it("names the one signed-out screen when there is no session", () => {
    // Signing in is by emailed code, so there is no sign-up or reset screen
    // for the heading to follow.
    expect(dialogTitle({ account: null, isLoading: false })).toEqual({
      key: "login",
    });
  });

  it("stays generic until the session is known", () => {
    // The body is a "loading" line at this point, so a heading of "Log in" over
    // it would announce a screen that may never be shown.
    expect(dialogTitle({ account: ada, isLoading: true })).toEqual({
      key: "account",
    });
  });

  it("agrees with the trigger in every state", () => {
    // The pair are read in one glance, so they cannot disagree about whether
    // there is a session, or whose.
    for (const account of [ada, nameless, null]) {
      for (const isLoading of [true, false]) {
        expect(dialogTitle({ account, isLoading })).toEqual(
          triggerLabel({ account, isLoading }),
        );
      }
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
