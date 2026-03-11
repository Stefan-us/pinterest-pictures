import { NextRequest, NextResponse } from "next/server";
import { list } from "@vercel/blob";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const collection = searchParams.get("collection") || "default";

  const safeCollection = collection
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9-_]/g, "-")
    .replace(/-+/g, "-");

  try {
    const { blobs } = await list({ prefix: `${safeCollection}/` });

    const images = blobs.map((blob) => ({
      name: blob.pathname.split("/").pop() || blob.pathname,
      url: blob.url,
      downloadUrl: blob.downloadUrl,
      size: blob.size,
      uploadedAt: blob.uploadedAt,
    }));

    return NextResponse.json({ images, collection: safeCollection });
  } catch (e) {
    return NextResponse.json(
      {
        error: `Failed to list images: ${e instanceof Error ? e.message : "unknown"}`,
      },
      { status: 500 }
    );
  }
}
