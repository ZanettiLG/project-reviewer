import { useState, useEffect, useCallback } from "react";
import { useQuery } from "@tanstack/react-query";

// ── Types ──

export interface ReviewMeta {
  id: string;
  repoUrl: string;
  status: "running" | "done" | "error";
  progress: number;
  stage: string;
  detail?: string;
  errors: string[];
}

export interface ReviewProgress {
  stage: string;
  progress: number;
  detail?: string;
}

// ── API Client ──

const BASE = "/api/v1";

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`${BASE}${path}`, init);
  if (!res.ok) throw new Error(`API error: ${res.status}`);
  return res.json();
}

// ── Hook: Start a review ──

export function useStartReview() {
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  const start = useCallback(async (repoUrl: string, branch?: string) => {
    setIsStarting(true);
    try {
      const { reviewId } = await api<{ reviewId: string }>("/review", {
        method: "POST",
        body: JSON.stringify({ repoUrl, branch: branch ?? "main" }),
        headers: { "Content-Type": "application/json" },
      });
      setReviewId(reviewId);
      return reviewId;
    } finally {
      setIsStarting(false);
    }
  }, []);

  return { reviewId, start, isStarting };
}

// ── Hook: Poll review status ──

export function useReviewStatus(reviewId: string | null) {
  return useQuery({
    queryKey: ["review", reviewId],
    queryFn: () => api<ReviewMeta>(`/review/${reviewId}`),
    enabled: !!reviewId,
    refetchInterval: (query) =>
      query.state.data?.status === "running" ? 1000 : false,
  });
}

// ── Hook: SSE progress streaming ──

export function useReviewStream(reviewId: string | null) {
  const [progress, setProgress] = useState<ReviewProgress | null>(null);
  const [isComplete, setIsComplete] = useState(false);
  const [streamErrors, setStreamErrors] = useState<string[]>([]);

  useEffect(() => {
    if (!reviewId) return;

    setProgress(null);
    setIsComplete(false);
    setStreamErrors([]);

    const es = new EventSource(`${BASE}/review/${reviewId}/stream`);

    es.addEventListener("stage", (e) => {
      setProgress(JSON.parse(e.data));
    });

    es.addEventListener("workerProgress", (e) => {
      setProgress(JSON.parse(e.data));
    });

    es.addEventListener("complete", () => {
      setIsComplete(true);
      setProgress({ stage: "done", progress: 1.0 });
      es.close();
    });

    es.addEventListener("error", (e) => {
      let payload: unknown = "Stream connection error";
      if ("data" in e && typeof e.data === "string" && e.data.length > 0) {
        try {
          payload = JSON.parse(e.data);
        } catch {
          payload = e.data;
        }
      }

      if (payload && typeof payload === "object" && "errors" in payload) {
        const errors = (payload as { errors?: unknown }).errors;
        if (Array.isArray(errors)) {
          setStreamErrors((prev) => [...prev, ...errors.map(String)]);
          return;
        }
      }

      setStreamErrors((prev) => [...prev, String(payload)]);
    });

    return () => es.close();
  }, [reviewId]);

  return { progress, isComplete, errors: streamErrors };
}

// ── Hook: Fetch report ──

export function useReportData(reviewId: string | null) {
  const md = useQuery({
    queryKey: ["report", reviewId, "md"],
    queryFn: () =>
      fetch(`${BASE}/review/${reviewId}/report.md`).then((r) => r.text()),
    enabled: !!reviewId,
  });

  const json = useQuery({
    queryKey: ["report", reviewId, "json"],
    queryFn: () =>
      api<Record<string, unknown>>(`/review/${reviewId}/report.json`),
    enabled: !!reviewId,
  });

  return { markdown: md.data, data: json.data, isLoading: md.isLoading || json.isLoading };
}
