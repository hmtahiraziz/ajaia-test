/**
 * Full-page navigation. Used on purpose in two cases where a client-side
 * router transition is the wrong tool:
 *
 * - signing in or out: a hard load guarantees nothing rendered or cached for
 *   the previous user is reused;
 * - file downloads from an API route.
 */
export function hardNavigate(path: string): void {
  window.location.assign(path);
}
