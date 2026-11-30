import { Check, CircleAlert, LoaderCircle } from "lucide-react";
import type { SaveStatus } from "@/components/editor/useAutosave";

export function SaveIndicator({
  status,
  onRetry,
}: {
  status: SaveStatus;
  onRetry: () => void;
}) {
  return (
    <div aria-live="polite" className="flex min-h-6 items-center gap-1.5 text-sm text-muted">
      {status.state === "saved" && (
        <>
          <Check className="size-4 text-success" aria-hidden />
          <span>Saved</span>
        </>
      )}
      {status.state === "unsaved" && <span>Unsaved changes…</span>}
      {status.state === "saving" && (
        <>
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          <span>Saving…</span>
        </>
      )}
      {status.state === "error" && (
        <span role="alert" className="flex flex-wrap items-center gap-x-2 text-danger">
          <span className="flex items-center gap-1.5">
            <CircleAlert className="size-4 shrink-0" aria-hidden />
            Not saved: {status.message}
          </span>
          <button
            type="button"
            onClick={onRetry}
            className="rounded font-medium underline underline-offset-2 hover:text-danger-strong"
          >
            Retry
          </button>
        </span>
      )}
    </div>
  );
}
