"use client";

import { useState, useCallback } from "react";
import type {
  ImageItem,
  SavedImage,
  AppStep,
  ResolvedImage,
  ResolutionError,
} from "@/lib/types";

const QUALITY_LABELS: Record<string, { label: string; color: string }> = {
  original: { label: "Original", color: "bg-green-100 text-green-800" },
  "1200": { label: "1200px", color: "bg-blue-100 text-blue-800" },
  "736": { label: "736px", color: "bg-yellow-100 text-yellow-800" },
  "474": { label: "474px (fallback)", color: "bg-orange-100 text-orange-800" },
  unknown: { label: "Unknown", color: "bg-gray-100 text-gray-800" },
};

export default function Home() {
  const [step, setStep] = useState<AppStep>("input");
  const [urlInput, setUrlInput] = useState("");
  const [baseName, setBaseName] = useState("");
  const [collection, setCollection] = useState("");
  const [images, setImages] = useState<ImageItem[]>([]);
  const [resolveErrors, setResolveErrors] = useState<ResolutionError[]>([]);
  const [savedImages, setSavedImages] = useState<SavedImage[]>([]);
  const [saveErrors, setSaveErrors] = useState<{ index: number; error: string }[]>([]);
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState("");

  const parseUrls = useCallback((input: string): string[] => {
    return input
      .split(/[\n,]+/)
      .map((u) => u.trim())
      .filter(Boolean)
      .filter((u, i, arr) => arr.indexOf(u) === i);
  }, []);

  const handleResolve = async () => {
    const urls = parseUrls(urlInput);
    if (urls.length === 0) return;
    if (!baseName.trim()) return;

    setLoading(true);
    setProgress("Resolving Pinterest images...");
    setResolveErrors([]);

    try {
      const response = await fetch("/api/resolve", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ urls }),
      });

      const data = await response.json();

      if (!response.ok) {
        setResolveErrors([{ pinUrl: "", error: data.error }]);
        setLoading(false);
        setProgress("");
        return;
      }

      const resolved: ResolvedImage[] = data.resolved || [];
      const errors: ResolutionError[] = data.errors || [];

      const items: ImageItem[] = resolved.map((r, i) => ({
        id: `img-${i}-${Date.now()}`,
        pinUrl: r.pinUrl,
        imageUrl: r.url,
        quality: r.quality,
        contentType: r.contentType,
        status: "approved" as const,
      }));

      setImages(items);
      setResolveErrors(errors);
      setStep("preview");
    } catch (e) {
      setResolveErrors([
        {
          pinUrl: "",
          error: `Network error: ${e instanceof Error ? e.message : "unknown"}`,
        },
      ]);
    } finally {
      setLoading(false);
      setProgress("");
    }
  };

  const toggleStatus = (id: string) => {
    setImages((prev) =>
      prev.map((img) =>
        img.id === id
          ? {
              ...img,
              status: img.status === "approved" ? "rejected" : "approved",
            }
          : img
      )
    );
  };

  const selectAll = () => {
    setImages((prev) => prev.map((img) => ({ ...img, status: "approved" })));
  };

  const rejectAll = () => {
    setImages((prev) => prev.map((img) => ({ ...img, status: "rejected" })));
  };

  const handleSave = async () => {
    const approved = images.filter((img) => img.status === "approved");
    if (approved.length === 0) return;

    setStep("saving");
    setLoading(true);
    setProgress(`Saving ${approved.length} images...`);
    setSaveErrors([]);

    try {
      const response = await fetch("/api/save", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: approved.map((img) => ({
            url: img.imageUrl,
            contentType: img.contentType,
          })),
          baseName: baseName.trim(),
          collection: collection.trim() || "default",
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        setSaveErrors([{ index: -1, error: data.error }]);
        setStep("preview");
        return;
      }

      setSavedImages(data.saved || []);
      setSaveErrors(data.errors || []);
      setStep("results");
    } catch (e) {
      setSaveErrors([
        {
          index: -1,
          error: `Network error: ${e instanceof Error ? e.message : "unknown"}`,
        },
      ]);
      setStep("preview");
    } finally {
      setLoading(false);
      setProgress("");
    }
  };

  const handleReset = () => {
    setStep("input");
    setUrlInput("");
    setImages([]);
    setResolveErrors([]);
    setSavedImages([]);
    setSaveErrors([]);
  };

  return (
    <main className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-4 py-8">
        <header className="mb-8">
          <h1 className="text-2xl font-bold text-foreground">
            Pinterest Image Saver
          </h1>
          <p className="text-sm text-gray-500 mt-1">
            Save high-quality images from Pinterest with automatic naming
          </p>
        </header>

        {/* Step indicator */}
        <div className="flex gap-2 mb-6 text-sm">
          {(["input", "preview", "results"] as const).map((s) => (
            <span
              key={s}
              className={`px-3 py-1 rounded-full ${
                step === s || (step === "saving" && s === "preview")
                  ? "bg-foreground text-background font-medium"
                  : "bg-gray-200 text-gray-500 dark:bg-gray-800"
              }`}
            >
              {s === "input"
                ? "1. Input"
                : s === "preview"
                  ? "2. Preview"
                  : "3. Results"}
            </span>
          ))}
        </div>

        {/* Loading overlay */}
        {loading && (
          <div className="mb-4 p-3 bg-blue-50 dark:bg-blue-950 border border-blue-200 dark:border-blue-800 rounded-lg text-sm text-blue-800 dark:text-blue-200">
            <span className="inline-block animate-spin mr-2">&#9696;</span>
            {progress}
          </div>
        )}

        {/* STEP 1: Input */}
        {step === "input" && (
          <div className="space-y-4">
            <div>
              <label className="block text-sm font-medium mb-1">
                Pinterest URLs
              </label>
              <textarea
                className="w-full h-40 p-3 border rounded-lg font-mono text-sm bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                placeholder={"Paste Pinterest URLs here (one per line or comma-separated)\n\nhttps://www.pinterest.com/pin/123456789/\nhttps://pin.it/abc123"}
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
              />
              <p className="text-xs text-gray-400 mt-1">
                {parseUrls(urlInput).length} URL(s) detected
              </p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className="block text-sm font-medium mb-1">
                  Base filename
                </label>
                <input
                  type="text"
                  className="w-full p-2 border rounded-lg text-sm bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  placeholder="e.g. burger-bowl"
                  value={baseName}
                  onChange={(e) => setBaseName(e.target.value)}
                />
                <p className="text-xs text-gray-400 mt-1">
                  Images saved as: {baseName.trim() || "name"}-1.jpg,{" "}
                  {baseName.trim() || "name"}-2.jpg, ...
                </p>
              </div>
              <div>
                <label className="block text-sm font-medium mb-1">
                  Collection name
                </label>
                <input
                  type="text"
                  className="w-full p-2 border rounded-lg text-sm bg-white dark:bg-gray-900 border-gray-300 dark:border-gray-700 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 outline-none"
                  placeholder="e.g. recipes (default: default)"
                  value={collection}
                  onChange={(e) => setCollection(e.target.value)}
                />
                <p className="text-xs text-gray-400 mt-1">
                  Cloud folder for organizing saved images
                </p>
              </div>
            </div>

            {resolveErrors.length > 0 && (
              <div className="p-3 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg text-sm text-red-800 dark:text-red-200">
                {resolveErrors.map((e, i) => (
                  <p key={i}>
                    {e.pinUrl && (
                      <span className="font-mono text-xs">{e.pinUrl}: </span>
                    )}
                    {e.error}
                  </p>
                ))}
              </div>
            )}

            <button
              onClick={handleResolve}
              disabled={
                loading ||
                parseUrls(urlInput).length === 0 ||
                !baseName.trim()
              }
              className="px-6 py-2 bg-foreground text-background rounded-lg font-medium text-sm disabled:opacity-40 hover:opacity-80 transition-opacity"
            >
              Resolve Images
            </button>
          </div>
        )}

        {/* STEP 2: Preview */}
        {step === "preview" && (
          <div className="space-y-4">
            <div className="flex gap-2 items-center justify-between">
              <div className="flex gap-2">
                <button
                  onClick={selectAll}
                  className="px-3 py-1 text-xs border rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 border-gray-300 dark:border-gray-700"
                >
                  Select all
                </button>
                <button
                  onClick={rejectAll}
                  className="px-3 py-1 text-xs border rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 border-gray-300 dark:border-gray-700"
                >
                  Reject all
                </button>
              </div>
              <p className="text-sm text-gray-500">
                {images.filter((i) => i.status === "approved").length} of{" "}
                {images.length} approved
              </p>
            </div>

            {resolveErrors.length > 0 && (
              <div className="p-3 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg text-sm text-red-800 dark:text-red-200">
                <p className="font-medium mb-1">
                  Failed to resolve {resolveErrors.length} URL(s):
                </p>
                {resolveErrors.map((e, i) => (
                  <p key={i} className="text-xs">
                    {e.pinUrl && (
                      <span className="font-mono">{e.pinUrl}: </span>
                    )}
                    {e.error}
                  </p>
                ))}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {images.map((img) => (
                <div
                  key={img.id}
                  className={`border rounded-lg overflow-hidden transition-all ${
                    img.status === "approved"
                      ? "border-green-400 dark:border-green-600 ring-2 ring-green-200 dark:ring-green-800"
                      : "border-gray-300 dark:border-gray-700 opacity-60"
                  }`}
                >
                  <div className="relative aspect-square bg-gray-100 dark:bg-gray-900">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={img.imageUrl}
                      alt="Pinterest image"
                      className="w-full h-full object-contain"
                      loading="lazy"
                    />
                  </div>
                  <div className="p-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-xs px-2 py-0.5 rounded-full ${
                          QUALITY_LABELS[img.quality]?.color ||
                          "bg-gray-100 text-gray-800"
                        }`}
                      >
                        {QUALITY_LABELS[img.quality]?.label || img.quality}
                      </span>
                      <span className="text-xs text-gray-400">
                        {img.contentType}
                      </span>
                    </div>
                    <p className="text-xs text-gray-400 truncate font-mono">
                      {img.pinUrl}
                    </p>
                    <button
                      onClick={() => toggleStatus(img.id)}
                      className={`w-full py-1.5 text-sm font-medium rounded transition-colors ${
                        img.status === "approved"
                          ? "bg-green-500 text-white hover:bg-green-600"
                          : "bg-gray-200 text-gray-600 hover:bg-gray-300 dark:bg-gray-800 dark:text-gray-400"
                      }`}
                    >
                      {img.status === "approved" ? "Approved" : "Rejected"}
                    </button>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex gap-3 pt-4">
              <button
                onClick={() => setStep("input")}
                className="px-4 py-2 text-sm border rounded-lg hover:bg-gray-100 dark:hover:bg-gray-800 border-gray-300 dark:border-gray-700"
              >
                Back
              </button>
              <button
                onClick={handleSave}
                disabled={
                  loading ||
                  images.filter((i) => i.status === "approved").length === 0
                }
                className="px-6 py-2 bg-foreground text-background rounded-lg font-medium text-sm disabled:opacity-40 hover:opacity-80 transition-opacity"
              >
                Save {images.filter((i) => i.status === "approved").length}{" "}
                Approved Image(s)
              </button>
            </div>
          </div>
        )}

        {/* STEP 2.5: Saving */}
        {step === "saving" && (
          <div className="text-center py-12">
            <p className="text-lg">Saving images to cloud storage...</p>
          </div>
        )}

        {/* STEP 3: Results */}
        {step === "results" && (
          <div className="space-y-4">
            {savedImages.length > 0 && (
              <div className="p-4 bg-green-50 dark:bg-green-950 border border-green-200 dark:border-green-800 rounded-lg">
                <p className="font-medium text-green-800 dark:text-green-200 mb-3">
                  {savedImages.length} image(s) saved successfully
                </p>
                <div className="space-y-2">
                  {savedImages.map((img) => (
                    <div
                      key={img.name}
                      className="flex items-center justify-between bg-white dark:bg-gray-900 p-3 rounded-lg border border-green-100 dark:border-green-900"
                    >
                      <div className="flex items-center gap-3">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={img.url}
                          alt={img.name}
                          className="w-12 h-12 object-cover rounded"
                        />
                        <span className="text-sm font-mono">{img.name}</span>
                      </div>
                      <div className="flex gap-2">
                        <a
                          href={img.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-3 py-1 text-xs border rounded hover:bg-gray-100 dark:hover:bg-gray-800 border-gray-300 dark:border-gray-700"
                        >
                          Open
                        </a>
                        <a
                          href={img.downloadUrl}
                          download={img.name}
                          className="px-3 py-1 text-xs bg-foreground text-background rounded hover:opacity-80"
                        >
                          Download
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {saveErrors.length > 0 && (
              <div className="p-3 bg-red-50 dark:bg-red-950 border border-red-200 dark:border-red-800 rounded-lg text-sm text-red-800 dark:text-red-200">
                <p className="font-medium mb-1">Some images failed to save:</p>
                {saveErrors.map((e, i) => (
                  <p key={i} className="text-xs">
                    Item {e.index + 1}: {e.error}
                  </p>
                ))}
              </div>
            )}

            <button
              onClick={handleReset}
              className="px-6 py-2 bg-foreground text-background rounded-lg font-medium text-sm hover:opacity-80 transition-opacity"
            >
              Start New Batch
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
