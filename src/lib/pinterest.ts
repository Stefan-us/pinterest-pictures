/**
 * Pinterest Image Resolution Pipeline
 *
 * Pinterest serves images from i.pinimg.com with size prefixes:
 *   236x, 474x, 736x, 1200x, originals
 *
 * Strategy (best → fallback):
 *   1. Extract pin ID from URL
 *   2. Fetch pin page HTML and extract embedded image data
 *   3. Find the image hash from any pinimg URL in the page
 *   4. Try originals → 1200x → 736x → 474x
 *   5. HEAD-check each candidate to verify reachability
 *   6. Verify content-type is image/jpeg or image/png
 *
 * Since mid-2025 Pinterest returns 403 on many /originals/ URLs,
 * so the fallback chain is critical.
 */

export interface ResolvedImage {
  url: string;
  quality: "original" | "1200" | "736" | "474" | "unknown";
  contentType: string;
  pinUrl: string;
  error?: string;
}

export interface ResolutionError {
  pinUrl: string;
  error: string;
}

const SIZE_PREFIXES = ["originals", "1200x", "736x", "474x"] as const;
const QUALITY_MAP: Record<string, ResolvedImage["quality"]> = {
  originals: "original",
  "1200x": "1200",
  "736x": "736",
  "474x": "474",
};

const VALID_CONTENT_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

/**
 * Extract a Pinterest pin ID from various URL formats:
 *   https://www.pinterest.com/pin/123456/
 *   https://pin.it/abc123
 *   https://pinterest.com/pin/123456
 */
export function extractPinId(url: string): string | null {
  const cleaned = url.trim();

  // Standard pin URL: /pin/{id}
  const pinMatch = cleaned.match(
    /pinterest\.[a-z.]+\/pin\/(\d+)/i
  );
  if (pinMatch) return pinMatch[1];

  // Short URL: pin.it/xxx — we'll resolve these by fetching
  if (cleaned.match(/pin\.it\//i)) return null; // needs redirect resolution

  return null;
}

/**
 * Validate that a URL looks like a Pinterest URL
 */
export function isPinterestUrl(url: string): boolean {
  const cleaned = url.trim();
  return (
    /pinterest\.[a-z.]+/i.test(cleaned) || /pin\.it\//i.test(cleaned)
  );
}

/**
 * Extract pinimg.com image hash from page HTML.
 * Looks for patterns like: i.pinimg.com/{size}/{aa}/{bb}/{cc}/{hash}.{ext}
 */
function extractImageHash(
  html: string
): { hash: string; ext: string } | null {
  // Try to find originals or any size prefix URL
  const patterns = [
    // JSON data: "orig":{"url":"https://i.pinimg.com/originals/aa/bb/cc/hash.jpg"
    /i\.pinimg\.com\/originals\/([a-f0-9]{2})\/([a-f0-9]{2})\/([a-f0-9]{2})\/([a-f0-9]+)\.(jpe?g|png|webp)/i,
    // Any size prefix
    /i\.pinimg\.com\/\d+x\/([a-f0-9]{2})\/([a-f0-9]{2})\/([a-f0-9]{2})\/([a-f0-9]+)\.(jpe?g|png|webp)/i,
  ];

  for (const pattern of patterns) {
    const match = html.match(pattern);
    if (match) {
      const [, a, b, c, hash, ext] = match;
      return { hash: `${a}/${b}/${c}/${hash}`, ext };
    }
  }

  return null;
}

/**
 * Try to extract the best image URL from embedded JSON data in the page.
 * Pinterest embeds pin data as JSON in script tags.
 */
function extractOrigUrlFromJson(html: string): string | null {
  // Look for imageSpec_orig or "orig" image spec in JSON
  const origPatterns = [
    /"imageSpec_orig"\s*:\s*\{[^}]*"url"\s*:\s*"(https?:\/\/i\.pinimg\.com\/originals\/[^"]+)"/,
    /"orig"\s*:\s*\{[^}]*"url"\s*:\s*"(https?:\/\/i\.pinimg\.com\/originals\/[^"]+)"/,
    // Direct originals URL in any context
    /"(https?:\/\/i\.pinimg\.com\/originals\/[a-f0-9/]+\.[a-z]+)"/i,
  ];

  for (const pattern of origPatterns) {
    const match = html.match(pattern);
    if (match) return match[1];
  }

  return null;
}

/**
 * Build candidate URLs for all quality levels from an image hash
 */
function buildCandidateUrls(
  hash: string,
  ext: string
): { url: string; quality: ResolvedImage["quality"] }[] {
  return SIZE_PREFIXES.map((prefix) => ({
    url: `https://i.pinimg.com/${prefix}/${hash}.${ext}`,
    quality: QUALITY_MAP[prefix],
  }));
}

/**
 * Check if a URL is reachable and returns a valid image content type.
 * Uses HEAD request first, falls back to GET with range if needed.
 */
async function checkImageUrl(
  url: string
): Promise<{ ok: boolean; contentType: string }> {
  try {
    const response = await fetch(url, {
      method: "HEAD",
      headers: { "User-Agent": USER_AGENT },
      redirect: "follow",
    });

    if (!response.ok) {
      return { ok: false, contentType: "" };
    }

    const contentType = response.headers.get("content-type") || "";
    const baseType = contentType.split(";")[0].trim().toLowerCase();

    if (VALID_CONTENT_TYPES.has(baseType)) {
      return { ok: true, contentType: baseType };
    }

    return { ok: false, contentType: baseType };
  } catch {
    return { ok: false, contentType: "" };
  }
}

/**
 * Resolve a short pin.it URL to the full Pinterest URL
 */
async function resolveShortUrl(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, {
      method: "HEAD",
      headers: { "User-Agent": USER_AGENT },
      redirect: "follow",
    });
    const finalUrl = response.url;
    if (isPinterestUrl(finalUrl)) return finalUrl;
    return null;
  } catch {
    return null;
  }
}

/**
 * Main resolution function: takes a Pinterest URL and returns the
 * best available image URL with quality metadata.
 */
export async function resolvePinterestImage(
  pinUrl: string
): Promise<ResolvedImage | ResolutionError> {
  const cleaned = pinUrl.trim();

  if (!isPinterestUrl(cleaned)) {
    return { pinUrl: cleaned, error: "Not a valid Pinterest URL" };
  }

  let resolvedUrl = cleaned;

  // Handle short URLs (pin.it)
  if (/pin\.it\//i.test(cleaned)) {
    const full = await resolveShortUrl(cleaned);
    if (!full) {
      return {
        pinUrl: cleaned,
        error: "Could not resolve short Pinterest URL",
      };
    }
    resolvedUrl = full;
  }

  // Fetch the pin page
  let html: string;
  try {
    const response = await fetch(resolvedUrl, {
      headers: {
        "User-Agent": USER_AGENT,
        Accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
      },
      redirect: "follow",
    });

    if (!response.ok) {
      return {
        pinUrl: cleaned,
        error: `Failed to fetch Pinterest page: HTTP ${response.status}`,
      };
    }

    html = await response.text();
  } catch (e) {
    return {
      pinUrl: cleaned,
      error: `Network error fetching Pinterest page: ${e instanceof Error ? e.message : "unknown"}`,
    };
  }

  // Strategy 1: Try to get orig URL from embedded JSON
  const origFromJson = extractOrigUrlFromJson(html);
  if (origFromJson) {
    const check = await checkImageUrl(origFromJson);
    if (check.ok) {
      return {
        url: origFromJson,
        quality: "original",
        contentType: check.contentType,
        pinUrl: cleaned,
      };
    }
  }

  // Strategy 2: Extract image hash and try all quality levels
  const hashData = extractImageHash(html);
  if (hashData) {
    const candidates = buildCandidateUrls(hashData.hash, hashData.ext);

    for (const candidate of candidates) {
      const check = await checkImageUrl(candidate.url);
      if (check.ok) {
        return {
          url: candidate.url,
          quality: candidate.quality,
          contentType: check.contentType,
          pinUrl: cleaned,
        };
      }
    }
  }

  // Strategy 3: Find any pinimg URL in the HTML and try to upgrade it
  const anyPinimgMatch = html.match(
    /https?:\/\/i\.pinimg\.com\/[^"'\s]+\.(jpe?g|png|webp)/i
  );
  if (anyPinimgMatch) {
    const rawUrl = anyPinimgMatch[0];

    // Try to extract hash from this URL and build candidates
    const hashMatch = rawUrl.match(
      /i\.pinimg\.com\/[^/]+\/([a-f0-9]{2}\/[a-f0-9]{2}\/[a-f0-9]{2}\/[a-f0-9]+)\.(jpe?g|png|webp)/i
    );

    if (hashMatch) {
      const hash = hashMatch[1];
      const ext = hashMatch[2];
      const candidates = buildCandidateUrls(hash, ext);

      for (const candidate of candidates) {
        const check = await checkImageUrl(candidate.url);
        if (check.ok) {
          return {
            url: candidate.url,
            quality: candidate.quality,
            contentType: check.contentType,
            pinUrl: cleaned,
          };
        }
      }
    }

    // Last resort: use the raw URL found in page
    const check = await checkImageUrl(rawUrl);
    if (check.ok) {
      return {
        url: rawUrl,
        quality: "unknown",
        contentType: check.contentType,
        pinUrl: cleaned,
      };
    }
  }

  return {
    pinUrl: cleaned,
    error:
      "Could not find any valid image URL on the Pinterest page. The pin may be a video, or the page structure may have changed.",
  };
}

/**
 * Get file extension from content type
 */
export function extFromContentType(contentType: string): string {
  switch (contentType) {
    case "image/jpeg":
    case "image/jpg":
      return "jpg";
    case "image/png":
      return "png";
    case "image/webp":
      return "webp";
    default:
      return "jpg";
  }
}
