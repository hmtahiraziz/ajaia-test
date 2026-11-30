"use client";

import { Button } from "@/components/ui/Button";

/** Shown when a page fails to render (for example, the database is unreachable). */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="flex flex-1 items-center justify-center px-4 py-16">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-semibold tracking-tight">Something went wrong</h1>
        <p className="mt-2 text-muted">
          We couldn’t load this page. Your documents are safe. Try again, and
          if it keeps happening, reload the page.
        </p>
        <Button variant="primary" className="mt-6" onClick={reset}>
          Try again
        </Button>
      </div>
    </main>
  );
}
