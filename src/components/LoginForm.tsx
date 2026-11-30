"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { InlineError } from "@/components/ui/Feedback";
import { api, errorMessage, jsonBody } from "@/lib/client/api";
import { initials } from "@/lib/client/format";
import { hardNavigate } from "@/lib/client/navigation";
import { DEMO_PASSWORD, DEMO_USERS } from "@/lib/demo-accounts";

const INPUT_CLASS =
  "mt-1 block min-h-11 w-full rounded-lg border border-line-strong bg-surface px-3 text-base " +
  "placeholder:text-[#8b877d]";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  /** Email of the account currently signing in, or null. */
  const [pending, setPending] = useState<string | null>(null);

  async function signIn(credentials: { email: string; password: string }) {
    setError(null);
    setPending(credentials.email);
    try {
      await api("/api/auth/login", { method: "POST", body: jsonBody(credentials) });
      hardNavigate("/");
    } catch (caught) {
      setError(errorMessage(caught));
      setPending(null);
    }
  }

  function handleSubmit(event: FormEvent) {
    event.preventDefault();
    void signIn({ email, password });
  }

  return (
    <div className="rounded-2xl border border-line bg-surface p-6 shadow-paper">
      <h2 className="text-base font-semibold">Demo accounts</h2>
      <p className="mt-1 text-sm text-muted">
        Pick an account to sign in. To test sharing, sign in as a second
        account in a private window.
      </p>
      <ul className="mt-4 space-y-2">
        {DEMO_USERS.map((user) => (
          <li key={user.id}>
            <button
              type="button"
              disabled={pending !== null}
              onClick={() => signIn({ email: user.email, password: DEMO_PASSWORD })}
              className="flex min-h-14 w-full items-center gap-3 rounded-xl border border-line px-3 text-left transition-colors duration-150 hover:border-accent hover:bg-accent-soft disabled:cursor-not-allowed disabled:opacity-60"
            >
              <span
                aria-hidden
                className="grid size-9 shrink-0 place-items-center rounded-full bg-sunken text-sm font-semibold text-muted"
              >
                {initials(user.name)}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block text-sm font-medium">
                  Sign in as {user.name}
                </span>
                <span className="block truncate text-sm text-muted">{user.email}</span>
              </span>
              {pending === user.email && (
                <span className="text-sm text-muted">Signing in…</span>
              )}
            </button>
          </li>
        ))}
      </ul>

      <div className="my-6 flex items-center gap-3 text-xs uppercase tracking-wide text-muted">
        <span className="h-px flex-1 bg-line" />
        or use email and password
        <span className="h-px flex-1 bg-line" />
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <label className="block text-sm font-medium">
          Email
          <input
            type="email"
            name="email"
            autoComplete="username"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="alice@example.com"
            className={INPUT_CLASS}
          />
        </label>
        <label className="block text-sm font-medium">
          Password
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            className={INPUT_CLASS}
          />
        </label>
        <p className="text-sm text-muted">
          All demo accounts use the password{" "}
          <code className="rounded bg-sunken px-1.5 py-0.5 font-mono text-[0.85em] text-ink">
            {DEMO_PASSWORD}
          </code>
          .
        </p>
        <InlineError>{error}</InlineError>
        <Button
          type="submit"
          variant="secondary"
          className="w-full"
          loading={pending !== null && pending === email.trim().toLowerCase()}
          disabled={pending !== null}
        >
          Sign in
        </Button>
      </form>
    </div>
  );
}
