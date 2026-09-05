"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { MenuIcon, SearchIcon, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { ReactNode, useState } from "react";

import { AccountButton } from "../Account/AccountButton";

export const NavMenuMobile = ({
  logo,
  children,
  footer,
  showLogin,
}: {
  logo: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  showLogin: boolean;
}) => {
  const t = useTranslations("menu");
  const [open, setOpen] = useState(false);

  return (
    <nav className="flex w-auto items-center justify-between sm:hidden">
      <div className="flex items-center gap-8">
        {/* <SearchIcon className="size-6" /> */}
        {showLogin ? <AccountButton /> : null}
        <Dialog.Root open={open} onOpenChange={setOpen}>
          <Dialog.Trigger>
            <MenuIcon className="size-6" />
          </Dialog.Trigger>

          <Dialog.Portal>
            <Dialog.Overlay className="fixed left-0 top-0 flex h-screen w-screen overflow-y-auto bg-background">
              <Dialog.Content className="flex w-full flex-col p-6">
                <Dialog.Title className="hidden">{t("menu")}</Dialog.Title>

                <header className="flex items-center justify-between pb-6 text-nav">
                  {logo}
                  <div className="flex flex-row gap-8">
                    {/* <SearchIcon className="size-6" /> */}
                    <Dialog.Close>
                      <X className="size-6" />
                    </Dialog.Close>
                  </div>
                </header>

                <div className="flex h-full flex-col justify-between pb-16 pt-6">
                  <ol
                    className="flex flex-col gap-8 text-sm text-nav"
                    onClick={() => setOpen(false)}
                  >
                    {children}
                  </ol>
                  <footer>{footer}</footer>
                </div>
              </Dialog.Content>
            </Dialog.Overlay>
          </Dialog.Portal>
        </Dialog.Root>
      </div>
    </nav>
  );
};
