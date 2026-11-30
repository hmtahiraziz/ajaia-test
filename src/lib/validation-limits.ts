/**
 * Limits shared by server-side validation and client-side inputs. Kept apart
 * from validation.ts so client components don't pull in the server schemas.
 */
export const TITLE_MAX_LENGTH = 200;
export const CONTENT_MAX_BYTES = 1_000_000;
export const DEFAULT_TITLE = "Untitled document";
