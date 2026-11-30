"use client";

import { UserPlus } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { InlineError } from "@/components/ui/Feedback";
import { useToast } from "@/components/ui/Toast";
import { api, errorMessage, jsonBody } from "@/lib/client/api";
import { initials } from "@/lib/client/format";
import type { ShareRole } from "@/lib/db/schema";
import { DEMO_USERS } from "@/lib/demo-accounts";
import type { PublicUser, ShareEntry } from "@/lib/types";

const ROLE_OPTIONS: { value: ShareRole; label: string }[] = [
  { value: "viewer", label: "Can view" },
  { value: "editor", label: "Can edit" },
];

const FIELD_CLASS =
  "min-h-11 rounded-lg border border-line-strong bg-surface px-3 text-base sm:min-h-10 sm:text-sm";

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-xs font-semibold text-muted"
    >
      {initials(name)}
    </span>
  );
}

export function ShareDialog({
  documentId,
  owner,
  open,
  onClose,
}: {
  documentId: string;
  owner: PublicUser;
  open: boolean;
  onClose: () => void;
}) {
  const toast = useToast();
  const sharesUrl = `/api/documents/${documentId}/shares`;

  const [shares, setShares] = useState<ShareEntry[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("viewer");
  const [adding, setAdding] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  /** User id of the row with a request in flight. */
  const [busyUserId, setBusyUserId] = useState<string | null>(null);

  /** Bumped by "Try again" to re-run the load effect. */
  const [reloadKey, setReloadKey] = useState(0);

  // Load the current shares each time the dialog opens.
  useEffect(() => {
    if (!open) return;
    let active = true;
    api<{ shares: ShareEntry[] }>(sharesUrl).then(
      ({ shares: loaded }) => {
        if (active) setShares(loaded);
      },
      (caught) => {
        if (active) setLoadError(errorMessage(caught));
      },
    );
    return () => {
      active = false;
    };
  }, [open, sharesUrl, reloadKey]);

  function retryLoad() {
    setLoadError(null);
    setReloadKey((key) => key + 1);
  }

  function close() {
    setEmail("");
    setFormError(null);
    setLoadError(null);
    onClose();
  }

  async function addShare(event: FormEvent) {
    event.preventDefault();
    const trimmed = email.trim();
    if (trimmed === "") {
      setFormError("Enter the email address of the person to share with.");
      return;
    }
    setFormError(null);
    setAdding(true);
    try {
      const { share } = await api<{ share: ShareEntry }>(sharesUrl, {
        method: "POST",
        body: jsonBody({ email: trimmed, role }),
      });
      setShares((current) =>
        [...(current ?? []), share].sort((a, b) => a.name.localeCompare(b.name)),
      );
      setEmail("");
      toast.success(`Shared with ${share.name}.`);
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setAdding(false);
    }
  }

  async function changeRole(target: ShareEntry, nextRole: ShareRole) {
    setFormError(null);
    setBusyUserId(target.id);
    try {
      await api(`${sharesUrl}/${target.id}`, {
        method: "PATCH",
        body: jsonBody({ role: nextRole }),
      });
      setShares((current) =>
        (current ?? []).map((share) =>
          share.id === target.id ? { ...share, role: nextRole } : share,
        ),
      );
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setBusyUserId(null);
    }
  }

  async function remove(target: ShareEntry) {
    setFormError(null);
    setBusyUserId(target.id);
    try {
      await api(`${sharesUrl}/${target.id}`, { method: "DELETE" });
      setShares((current) => (current ?? []).filter((share) => share.id !== target.id));
      toast.success(`${target.name} no longer has access.`);
    } catch (caught) {
      setFormError(errorMessage(caught));
    } finally {
      setBusyUserId(null);
    }
  }

  const sharedIds = new Set((shares ?? []).map((share) => share.id));
  const suggestions = DEMO_USERS.filter(
    (user) => user.id !== owner.id && !sharedIds.has(user.id),
  );

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Share document"
      description="People you add can open this document from “Shared with me”."
    >
      <form onSubmit={addShare} noValidate>
        <div className="flex flex-col gap-2 sm:flex-row">
          <label className="sr-only" htmlFor="share-email">
            Email address
          </label>
          <input
            id="share-email"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@example.com"
            autoComplete="off"
            className={`${FIELD_CLASS} min-w-0 flex-1`}
          />
          <label className="sr-only" htmlFor="share-role">
            Access level
          </label>
          <select
            id="share-role"
            value={role}
            onChange={(event) => setRole(event.target.value as ShareRole)}
            className={FIELD_CLASS}
          >
            {ROLE_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
          <Button
            type="submit"
            variant="primary"
            loading={adding}
            icon={<UserPlus className="size-4" aria-hidden />}
          >
            Share
          </Button>
        </div>
        {suggestions.length > 0 && (
          <p className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted">
            Demo accounts:
            {suggestions.map((user) => (
              <button
                key={user.id}
                type="button"
                onClick={() => setEmail(user.email)}
                className="rounded-full border border-line px-2.5 py-1 text-ink hover:border-accent hover:bg-accent-soft"
              >
                {user.email}
              </button>
            ))}
          </p>
        )}
        <InlineError className="mt-3">{formError}</InlineError>
      </form>

      <h3 className="mt-6 text-sm font-semibold">People with access</h3>
      <ul className="mt-2 divide-y divide-line">
        <li className="flex items-center gap-3 py-3">
          <Avatar name={owner.name} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{owner.name} (you)</span>
            <span className="block truncate text-sm text-muted">{owner.email}</span>
          </span>
          <span className="text-sm text-muted">Owner</span>
        </li>

        {shares === null && !loadError && (
          <li className="py-3 text-sm text-muted" aria-busy="true">
            Loading people…
          </li>
        )}
        {loadError && (
          <li className="py-3">
            <InlineError>{loadError}</InlineError>
            <Button size="sm" className="mt-2" onClick={retryLoad}>
              Try again
            </Button>
          </li>
        )}
        {shares?.length === 0 && (
          <li className="py-3 text-sm text-muted">
            Only you can see this document. Add someone above to share it.
          </li>
        )}
        {shares?.map((share) => (
          <li key={share.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
            <Avatar name={share.name} />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-medium">{share.name}</span>
              <span className="block truncate text-sm text-muted">{share.email}</span>
            </span>
            <label className="sr-only" htmlFor={`role-${share.id}`}>
              Access level for {share.name}
            </label>
            <select
              id={`role-${share.id}`}
              value={share.role}
              disabled={busyUserId === share.id}
              onChange={(event) => changeRole(share, event.target.value as ShareRole)}
              className="min-h-10 rounded-lg border border-line bg-surface px-2 text-sm disabled:opacity-55"
            >
              {ROLE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
            <Button
              size="sm"
              variant="danger-ghost"
              disabled={busyUserId === share.id}
              onClick={() => remove(share)}
              aria-label={`Remove ${share.name}`}
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
    </Dialog>
  );
}
