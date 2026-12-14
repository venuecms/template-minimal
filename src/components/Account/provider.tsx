"use client";

import { useQuery } from "@tanstack/react-query";
import { PropsWithChildren, createContext, useContext, useMemo } from "react";

import { type Account, type SiteAuth, createSiteAuth } from "@/lib/auth";

import { accountQueryOptions } from "./queries";

interface AccountContextType {
  /** The signed-in visitor, or null once we know there is no session. */
  account: Account | null;
  /** True until the first `me` answer lands, so the trigger can stay quiet. */
  isLoading: boolean;
  /**
   * The auth calls bound to this site, for the forms behind the trigger. Shared
   * from here so the dialog signs in and out against the same site this read
   * asked about, and carries the `siteKey` those two cache under.
   */
  auth: SiteAuth;
}

const AccountContext = createContext<AccountContextType | undefined>(undefined);

export const AccountProvider = ({
  siteKey,
  enabled,
  children,
}: PropsWithChildren<{
  siteKey: string;
  /**
   * Whether this site offers accounts at all. Sites that do not should never
   * pay for the `me` request, and by the schema's default most do not.
   */
  enabled: boolean;
}>) => {
  // One binding for the lifetime of the site rather than one per call, so the
  // read here and the forms behind the trigger send on the same client.
  const auth = useMemo(() => createSiteAuth(siteKey), [siteKey]);

  // Reading only: signing in and out write the new session into this same entry
  // themselves, so there is nothing here to refresh on their behalf.
  const { data, isPending } = useQuery({
    ...accountQueryOptions(auth),
    enabled,
  });

  const contextValue = useMemo(
    () => ({
      account: data ?? null,
      // A disabled query never resolves, which would otherwise read as
      // "loading" forever.
      isLoading: enabled && isPending,
      auth,
    }),
    [data, enabled, isPending, auth],
  );

  return (
    <AccountContext.Provider value={contextValue}>
      {children}
    </AccountContext.Provider>
  );
};

export const useAccount = (): AccountContextType => {
  const context = useContext(AccountContext);
  if (context === undefined) {
    throw new Error("useAccount must be used within an AccountProvider");
  }
  return context;
};
