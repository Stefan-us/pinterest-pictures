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

export interface ImageItem {
  id: string;
  pinUrl: string;
  imageUrl: string;
  quality: ResolvedImage["quality"];
  contentType: string;
  status: "pending" | "approved" | "rejected";
  error?: string;
}

export interface SavedImage {
  name: string;
  url: string;
  downloadUrl: string;
  index: number;
}

export type AppStep = "input" | "preview" | "saving" | "results";
