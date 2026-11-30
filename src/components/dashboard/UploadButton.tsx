"use client";

import { Upload } from "lucide-react";
import { useRef, useState, type ChangeEvent } from "react";
import { Button } from "@/components/ui/Button";
import { api, errorMessage } from "@/lib/client/api";
import {
  IMPORT_ACCEPT,
  IMPORT_EXTENSIONS,
  IMPORT_MAX_BYTES,
  IMPORT_MAX_LABEL,
} from "@/lib/import/limits";
import type { DocumentSummary } from "@/lib/types";

/** Mirrors the server's checks so obvious mistakes get instant feedback. */
function validateFile(file: File): string | null {
  const name = file.name.toLowerCase();
  if (!IMPORT_EXTENSIONS.some((extension) => name.endsWith(extension))) {
    return `“${file.name}” isn't a supported file type. Upload one of: ${IMPORT_EXTENSIONS.join(", ")}.`;
  }
  if (file.size === 0) return `“${file.name}” is empty.`;
  if (file.size > IMPORT_MAX_BYTES) {
    return `“${file.name}” is too large. The limit is ${IMPORT_MAX_LABEL}.`;
  }
  return null;
}

export function UploadButton({
  onUploaded,
  onError,
  disabled = false,
}: {
  onUploaded: (document: DocumentSummary) => void;
  onError: (message: string | null) => void;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);

  async function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Reset so choosing the same file again still fires a change event.
    event.target.value = "";
    if (!file) return;

    const problem = validateFile(file);
    if (problem) {
      onError(problem);
      return;
    }

    onError(null);
    setUploading(true);
    try {
      const body = new FormData();
      body.append("file", file);
      const { document } = await api<{ document: DocumentSummary }>(
        "/api/documents/import",
        { method: "POST", body },
      );
      onUploaded(document);
    } catch (caught) {
      onError(errorMessage(caught));
    } finally {
      setUploading(false);
    }
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={IMPORT_ACCEPT}
        onChange={handleChange}
        className="sr-only"
        tabIndex={-1}
        aria-hidden
      />
      <Button
        onClick={() => inputRef.current?.click()}
        loading={uploading}
        disabled={disabled}
        icon={<Upload className="size-4" aria-hidden />}
      >
        {uploading ? "Uploading…" : "Upload file"}
      </Button>
    </>
  );
}
