import { requireUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db/client";
import { badRequest } from "@/lib/errors";
import { apiRoute } from "@/lib/http";
import { convertFileToDocument } from "@/lib/import/convert";
import { IMPORT_MAX_BYTES, IMPORT_MAX_LABEL } from "@/lib/import/limits";
import { createDocument } from "@/lib/services/documents";

/** Multipart upload: field `file`. Creates a new document from the file. */
export const POST = apiRoute(async (request: Request) => {
  const user = await requireUser();

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    throw badRequest("Upload a file using multipart form data.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) {
    throw badRequest("Choose a file to upload.", "missing_file");
  }
  // Check the declared size before reading the bytes into memory.
  if (file.size > IMPORT_MAX_BYTES) {
    throw badRequest(
      `This file is too large. The limit is ${IMPORT_MAX_LABEL}.`,
      "file_too_large",
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  const imported = await convertFileToDocument(file.name, bytes);
  const document = await createDocument(getDb(), user.id, imported);
  return Response.json({ document }, { status: 201 });
});
