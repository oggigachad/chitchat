/**
 * Validates that a URL uses a safe protocol (http:, https:, or relative /)
 * to prevent javascript: or data: URI XSS in anchor hrefs.
 */
export function isSafeUrl(url?: string | null): boolean {
  if (!url || typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed) return false;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return true;
  try {
    const parsed = new URL(trimmed, window.location.origin);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export function safeHref(url?: string | null): string {
  return isSafeUrl(url) ? url!.trim() : '#';
}
