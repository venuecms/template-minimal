"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { UserCircle2, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { cn } from "@/lib/utils";

import { AccountMenu } from "./AccountMenu";
import { SignInForm } from "./SignInForm";
import { dialogTitle, readLabel, triggerLabel } from "./labels";
import { useAccount } from "./provider";

/**
 * The nav's account control: the trigger plus the dialog behind it, which
 * holds the sign-in form or, once there is a session, the account menu.
 */
export const AccountButton = ({ className }: { className?: string }) => {
  const t = useTranslations("account");
  const { account, isLoading } = useAccount();

  const [open, setOpen] = useState(false);

  // Both derived next door, where which state wins is pinned.
  const trigger = readLabel(triggerLabel({ account, isLoading }), t);
  const title = readLabel(dialogTitle({ account, isLoading }), t);

  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        className={cn("flex items-center gap-2 text-sm text-nav", className)}
      >
        <UserCircle2
          className="size-6"
          strokeWidth={2}
          absoluteStrokeWidth
          aria-hidden="true"
        />
        {/* The label names the button for screen readers in every state, but
            is only seen once someone is signed in: signed out, the icon alone
            is the log-in control. It is truncated when shown because it is
            whatever the account is named — which after a signup here is an
            email address, long enough to push the nav's own items off the
            row. */}
        <span
          className={cn(
            "sr-only",
            !isLoading && account && "sm:not-sr-only sm:max-w-40 sm:truncate",
          )}
        >
          {trigger}
        </span>
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-[rgba(0,0,0,0.1)] p-6 supports-[backdrop-filter]:backdrop-blur-sm">
          <Dialog.Content className="flex w-full max-w-sm flex-col gap-6 border border-muted bg-background p-6">
            <header className="flex items-center justify-between gap-4">
              <Dialog.Title className="text-lg">{title}</Dialog.Title>
              <Dialog.Close aria-label={t("close")}>
                <X className="size-5" />
              </Dialog.Close>
            </header>

            <Dialog.Description className="sr-only">{title}</Dialog.Description>

            {/* Same reason the label waits: opening before `me` answers would
                show the log-in form to someone already signed in. Saying so
                beats an empty dialog, which on a slow connection reads as a
                log-in screen that failed to render. */}
            {isLoading ? (
              <p className="py-4 text-sm" role="status">
                {t("loading")}
              </p>
            ) : account ? (
              <AccountMenu onSignedOut={() => setOpen(false)} />
            ) : (
              // Unmounted with the dialog, so reopening always starts from the
              // address rather than a half-entered code.
              <SignInForm onSignedIn={() => setOpen(false)} />
            )}
          </Dialog.Content>
        </Dialog.Overlay>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
