import { hardNavigate } from "@/lib/client/navigation";
import type { ApiErrorBody } from "@/lib/types";

/** An error response from our API, carrying the server's user-facing message. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

const NETWORK_MESSAGE = "Couldn't reach the server. Check your connection and try again.";

/**
 * Small fetch wrapper for our JSON API. Resolves with the parsed body or
 * throws an `ApiError`. An expired session sends the user back to sign in.
 */
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(path, {
      ...init,
      headers:
        init.body && !(init.body instanceof FormData)
          ? { "Content-Type": "application/json", ...init.headers }
          : init.headers,
    });
  } catch {
    throw new ApiError(0, "network_error", NETWORK_MESSAGE);
  }

  if (response.ok) return (await response.json()) as T;

  let code = "unknown_error";
  let message = "Something went wrong. Please try again.";
  try {
    const body = (await response.json()) as Partial<ApiErrorBody>;
    if (body.error) ({ code, message } = body.error);
  } catch {
    // Non-JSON error body (e.g. a platform-level 413); keep the generic message.
  }

  if (response.status === 401 && code === "unauthorized") {
    hardNavigate("/login");
  }
  throw new ApiError(response.status, code, message);
}

export function errorMessage(error: unknown): string {
  return error instanceof ApiError
    ? error.message
    : "Something went wrong. Please try again.";
}

export const jsonBody = (value: unknown) => JSON.stringify(value);
