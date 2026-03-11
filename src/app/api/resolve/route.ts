import { NextRequest, NextResponse } from "next/server";
import {
  resolvePinterestImage,
  isPinterestUrl,
  ResolvedImage,
  ResolutionError,
} from "@/lib/pinterest";

export const maxDuration = 60;

interface ResolveRequest {
  urls: string[];
}

function isResolved(
  r: ResolvedImage | ResolutionError
): r is ResolvedImage {
  return "url" in r;
}

export async function POST(request: NextRequest) {
  let body: ResolveRequest;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  if (!body.urls || !Array.isArray(body.urls) || body.urls.length === 0) {
    return NextResponse.json(
      { error: "urls must be a non-empty array" },
      { status: 400 }
    );
  }

  if (body.urls.length > 20) {
    return NextResponse.json(
      { error: "Maximum 20 URLs per request" },
      { status: 400 }
    );
  }

  // Deduplicate URLs
  const uniqueUrls = [...new Set(body.urls.map((u) => u.trim()))].filter(
    Boolean
  );

  // Validate all URLs first
  const invalidUrls = uniqueUrls.filter((u) => !isPinterestUrl(u));
  if (invalidUrls.length > 0) {
    return NextResponse.json(
      {
        error: `Invalid Pinterest URLs: ${invalidUrls.join(", ")}`,
      },
      { status: 400 }
    );
  }

  // Resolve all in parallel
  const results = await Promise.all(
    uniqueUrls.map((url) => resolvePinterestImage(url))
  );

  const resolved: ResolvedImage[] = [];
  const errors: ResolutionError[] = [];

  for (const result of results) {
    if (isResolved(result)) {
      resolved.push(result);
    } else {
      errors.push(result);
    }
  }

  return NextResponse.json({ resolved, errors });
}
