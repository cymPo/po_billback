"use client";

import * as React from "react";
import { createClient } from "@/utils/supabase/client";

export type PdfSourceState = {
  url: string; // "" when unavailable
  loading: boolean;
  error: string | null;
  refresh: () => void;
};

function normalizePath(input: string) {
  return input.trim().replace(/^\/+/, "");
}

function isHttpUrl(value: string) {
  return /^https?:\/\//i.test(value.trim());
}

async function urlExists(url: string) {
  try {
    const res = await fetch(url, { method: "HEAD" });
    return res.ok;
  } catch {
    try {
      const res = await fetch(url, { method: "GET" });
      return res.ok;
    } catch {
      return false;
    }
  }
}

function buildCandidates(rawPath: string, bucket: string, folder?: string) {
  let normalized = normalizePath(rawPath);

  // If storage_path was saved as "<bucket>/<path>", strip bucket prefix
  const bucketPrefix = `${bucket.toLowerCase()}/`;
  if (normalized.toLowerCase().startsWith(bucketPrefix)) {
    normalized = normalized.slice(bucketPrefix.length);
  }

  const cleanFolder = (folder ?? "").trim().replace(/^\/+|\/+$/g, "");
  const withFolder = cleanFolder
    ? normalized.startsWith(`${cleanFolder}/`)
      ? normalized
      : `${cleanFolder}/${normalized}`
    : normalized;

  return Array.from(new Set([normalized, withFolder].filter(Boolean)));
}

/**
 * Loads a PDF URL from Supabase Storage.
 * Assumes the bucket is PUBLIC (uses getPublicUrl).
 */
export function usePdfSource(
  storagePath: string | null | undefined,
  params: { bucket: string; folder?: string }
): PdfSourceState {
  const supabase = React.useMemo(() => createClient(), []);

  // Keep deps stable even if caller passes inline object
  const bucket = params.bucket;
  const folder = params.folder;

  const [nonce, refresh] = React.useReducer((x: number) => x + 1, 0);

  const [url, setUrl] = React.useState<string>("");
  const [loading, setLoading] = React.useState<boolean>(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;

    async function run() {
      const raw = (storagePath ?? "").trim();

      if (!raw) {
        setUrl("");
        setLoading(false);
        setError(null);
        return;
      }

      // If full URL is stored, use it directly
      if (isHttpUrl(raw)) {
        setUrl(raw);
        setLoading(false);
        setError(null);
        return;
      }

      setLoading(true);
      setError(null);

      const candidates = buildCandidates(raw, bucket, folder);

      for (const path of candidates) {
        const { data } = supabase.storage.from(bucket).getPublicUrl(path);
        const publicUrl = data?.publicUrl ?? "";
        if (!publicUrl) continue;

        const ok = await urlExists(publicUrl);
        if (cancelled) return;

        if (ok) {
          setUrl(publicUrl);
          setLoading(false);
          setError(null);
          return;
        }
      }

      if (!cancelled) {
        setUrl("");
        setLoading(false);
        setError(`Object not found. Tried: ${candidates.join(", ")}`);
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, [storagePath, bucket, folder, supabase, nonce]);

  return { url, loading, error, refresh };
}
