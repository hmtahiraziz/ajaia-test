"use client";

import { FileText, LogOut } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage } from "@/lib/client/api";
import { initials } from "@/lib/client/format";
import { hardNavigate } from "@/lib/client/navigation";
import type { PublicUser } from "@/lib/types";

export function UserMenu({ user }: { user: PublicUser }) {
  const toast = useToast();
  const [signingOut, setSigningOut] = useState(false);

  async function signOut() {
    setSigningOut(true);
    try {
      await api("/api/auth/logout", { method: "POST" });
      hardNavigate("/login");
    } catch (caught) {
      toast.error(errorMessage(caught));
      setSigningOut(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <span
        aria-hidden
        className="grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-xs font-semibold text-accent-strong"
      >
        {initials(user.name)}
      </span>
      <span className="hidden text-sm sm:block">
        <span className="sr-only">Signed in as </span>
        {user.name}
      </span>
      <Button
        variant="ghost"
        size="sm"
        onClick={signOut}
        loading={signingOut}
        icon={<LogOut className="size-4" aria-hidden />}
      >
        Sign out
      </Button>
    </div>
  );
}

export function AppHeader({ user }: { user: PublicUser }) {
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex h-14 w-full max-w-4xl items-center justify-between gap-4 px-4">
        <Link href="/" className="flex items-center gap-2 rounded-lg font-semibold tracking-tight">
          <span className="grid size-8 place-items-center rounded-lg bg-accent text-white">
            <FileText className="size-4" aria-hidden />
          </span>
          Ajaia Docs
        </Link>
        <UserMenu user={user} />
      </div>
    </header>
  );
}
