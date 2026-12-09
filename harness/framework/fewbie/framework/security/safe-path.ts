const MAX_INTERNAL_PATH_LENGTH = 2048;

/**
 * Whether a value is a safe same-origin absolute path for navigation.
 * Protocol-relative URLs, backslashes and control characters are rejected
 * before browser URL normalization can turn them into an off-site redirect.
 */
export function isSafeInternalPath(path: string | null | undefined): path is string {
  if (!path || path.length > MAX_INTERNAL_PATH_LENGTH) return false;
  if (!path.startsWith("/") || path.startsWith("//")) return false;
  if (path.includes("\\")) return false;
  if (/[\u0000-\u001f\u007f]/.test(path)) return false;
  return true;
}

/** Whether a value is an absolute HTTP or HTTPS URL safe for external navigation. */
export function isSafeExternalUrl(url: string | null | undefined): url is string {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}
