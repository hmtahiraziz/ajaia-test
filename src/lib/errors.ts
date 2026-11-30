/**
 * Domain errors thrown by services. Route handlers translate them into HTTP
 * responses in one place (see lib/http.ts), so services stay framework-free
 * and easy to test.
 */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const unauthorized = () =>
  new AppError(401, "unauthorized", "You need to sign in to do that.");

/**
 * Used both when a document does not exist and when the caller has no access
 * to it, so the API never confirms that someone else's document exists.
 */
export const documentNotFound = () =>
  new AppError(404, "not_found", "Document not found.");

export const forbidden = (message: string) =>
  new AppError(403, "forbidden", message);

export const badRequest = (message: string, code = "bad_request") =>
  new AppError(400, code, message);

export const conflict = (message: string) =>
  new AppError(409, "conflict", message);

export const notFound = (message: string) =>
  new AppError(404, "not_found", message);
