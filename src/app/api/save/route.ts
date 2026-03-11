import { NextRequest, NextResponse } from "next/server";
import { put } from "@vercel/blob";
import { extFromContentType } from "@/lib/pinterest";

export const maxDuration = 60;

interface SaveItem {
  url: string;
  contentType: string;
}

interface SaveRequest {
  items: SaveItem[];
  baseName: string;
  collection: string;
}

const USER_AGENT =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export async function POST(request: NextRequest) {
  let body: SaveRequest;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400 }
    );
  }

  const { items, baseName, collection } = body;

  if (!items || !Array.isArray(items) || items.length === 0) {
    return NextResponse.json(
      { error: "items must be a non-empty array" },
      { status: 400 }
    );
  }

  if (!baseName || typeof baseName !== "string") {
    return NextResponse.json(
      { error: "baseName is required" },
      { status: 400 }
    );
  }

  // Sanitize baseName and collection
  const safeName = baseName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, "-")
    .replace(/-+/g, "-");

  const safeCollection = (collection || "default")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, "-")
    .replace(/-+/g, "-");

  const saved: {
    name: string;
    url: string;
    downloadUrl: string;
    index: number;
  }[] = [];
  const errors: { index: number; error: string }[] = [];

  for (let i = 0; i < items.length; i++) {
    const item = items[i];
    const ext = extFromContentType(item.contentType);
    const fileName = `${safeName}-${i + 1}.${ext}`;
    const blobPath = `${safeCollection}/${fileName}`;

    try {
      // Fetch the image
      const response = await fetch(item.url, {
        headers: { "User-Agent": USER_AGENT },
      });

      if (!response.ok) {
        errors.push({
          index: i,
          error: `Failed to download image: HTTP ${response.status}`,
        });
        continue;
      }

      const imageBuffer = await response.arrayBuffer();

      // Upload to Vercel Blob
      const blob = await put(blobPath, Buffer.from(imageBuffer), {
        access: "public",
        contentType: item.contentType,
        addRandomSuffix: false,
      });

      saved.push({
        name: fileName,
        url: blob.url,
        downloadUrl: blob.downloadUrl,
        index: i,
      });
    } catch (e) {
      errors.push({
        index: i,
        error: `Error saving image: ${e instanceof Error ? e.message : "unknown"}`,
      });
    }
  }

  return NextResponse.json({ saved, errors });
}
