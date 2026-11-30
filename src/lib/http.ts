import { unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { AppError, badRequest } from "@/lib/errors";
import type { ApiErrorBody } from "@/lib/types";

function errorJson(status: number, code: string, message: string): Response {
  const body: ApiErrorBody = { error: { code, message } };
  return Response.json(body, { status });
}

export function toErrorResponse(error: unknown): Response {
  if (error instanceof AppError) {
    return errorJson(error.status, error.code, error.message);
  }
  if (error instanceof ZodError) {
    const message = error.issues[0]?.message ?? "Invalid request.";
    return errorJson(400, "validation_error", message);
  }
  console.error("Unhandled API error:", error);
  return errorJson(500, "internal_error", "Something went wrong on our side. Please try again.");
}

/**
 * Wraps a route handler so every failure becomes a consistent
 * `{ error: { code, message } }` response. Handlers just throw.
 */
export function apiRoute<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch (error) {
      // Let Next.js' own control-flow errors (prerender bail-outs) through.
      unstable_rethrow(error);
      return toErrorResponse(error);
    }
  };
}

export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw badRequest("Request body must be valid JSON.");
  }
}
