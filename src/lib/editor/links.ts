const SAFE_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

/**
 * True for links we are willing to store and export. Blocks `javascript:`,
 * `data:` and anything else that could execute when clicked.
 */
export function isSafeLinkHref(href: unknown): href is string {
  if (typeof href !== "string" || href.trim() === "") return false;
  try {
    return SAFE_PROTOCOLS.has(new URL(href.trim()).protocol);
  } catch {
    // Not an absolute URL (e.g. "/path" or "#section"): harmless.
    return !/^\s*[a-z][a-z0-9+.-]*:/i.test(href);
  }
}
