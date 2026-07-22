import { Hono } from "hono";
import { cors } from "hono/cors";
import { streamSSE } from "hono/streaming";
import { config } from "@reviewer/core";
import { getReviewerGraph } from "@reviewer/pipeline";

// ── In-memory review store ──

interface ReviewMeta {
  id: string;
  repoUrl: string;
  status: "running" | "done" | "error";
  progress: number;
  stage: string;
  detail?: string;
  errors: string[];
  result?: any;
  createdAt: Date;
}

const reviews = new Map<string, ReviewMeta>();
const emitters = new Map<string, Array<(event: any) => void>>();

function getMeta(id: string): ReviewMeta {
  if (!reviews.has(id)) {
    reviews.set(id, { id, repoUrl: "", status: "running", progress: 0, stage: "", errors: [], createdAt: new Date() });
  }
  return reviews.get(id)!;
}

function notify(id: string, event: any) {
  const subs = emitters.get(id);
  if (subs) for (const cb of subs) cb(event);
}

function emitProgress(
  meta: ReviewMeta,
  reviewId: string,
  event: "stage" | "workerProgress",
  stage: string,
  progress: number,
  detail = "",
) {
  meta.stage = stage;
  meta.progress = progress;
  meta.detail = detail;
  notify(reviewId, {
    event,
    data: { stage, progress, detail },
  });
}

// ── Router ──

export const reviewRouter = new Hono()
  .use("/api/*", cors({ origin: config.server.corsOrigins }))

  // POST /api/v1/review - start a review
  .post("/api/v1/review", async (c) => {
    const { repoUrl, branch } = await c.req.json();
    const id = crypto.randomUUID();
    const meta = getMeta(id);
    meta.repoUrl = repoUrl;

    // Run pipeline in background
    runPipeline(id, repoUrl, branch ?? "main").catch((err) => {
      meta.status = "error";
      meta.errors.push(err?.message ?? String(err));
      notify(id, { event: "error", data: { reviewId: id, errors: meta.errors } });
    });

    return c.json({ reviewId: id }, 202);
  })

  // GET /api/v1/review/:id - status
  .get("/api/v1/review/:id", (c) => {
    const id = c.req.param("id");
    const meta = reviews.get(id);
    if (!meta) return c.json({ error: "not found" }, 404);
    return c.json({
      id: meta.id,
      repoUrl: meta.repoUrl,
      status: meta.status,
      progress: meta.progress,
      stage: meta.stage,
      detail: meta.detail,
      errors: meta.errors,
    });
  })

  // GET /api/v1/review/:id/stream - SSE
  .get("/api/v1/review/:id/stream", (c) => {
    const id = c.req.param("id");
    const meta = reviews.get(id);
    if (!meta) return c.json({ error: "not found" }, 404);

    return streamSSE(c, async (stream) => {
      // Register subscriber
      const subs = emitters.get(id) ?? [];
      const cb = (event: any) => {
        stream.writeSSE({ data: JSON.stringify(event.data), event: event.event });
      };
      subs.push(cb);
      emitters.set(id, subs);

      // Send current state
      await stream.writeSSE({
        data: JSON.stringify({ stage: meta.stage, progress: meta.progress, detail: meta.detail }),
        event: "stage",
      });

      // Wait for completion or error
      await new Promise<void>((resolve) => {
        const check = setInterval(() => {
          if (meta.status === "done" || meta.status === "error") {
            clearInterval(check);
            resolve();
          }
        }, 500);
      });

      // Unsubscribe
      const idx = subs.indexOf(cb);
      if (idx >= 0) subs.splice(idx, 1);
    });
  })

  // GET /api/v1/review/:id/report.md
  .get("/api/v1/review/:id/report.md", (c) => {
    const id = c.req.param("id");
    const meta = reviews.get(id);
    if (!meta || !meta.result) return c.json({ error: "not found" }, 404);
    return c.newResponse(meta.result.finalReportMd ?? "# No report", 200, {
      "Content-Type": "text/markdown",
    });
  })

  // GET /api/v1/review/:id/report.json
  .get("/api/v1/review/:id/report.json", (c) => {
    const id = c.req.param("id");
    const meta = reviews.get(id);
    if (!meta || !meta.result) return c.json({ error: "not found" }, 404);
    return c.json(meta.result.finalReportJson ?? {});
  })

  // GET /api/v1/reviews - list recent reviews
  .get("/api/v1/reviews", (c) => {
    const all = [...reviews.values()]
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, config.server.maxStoredReviews)
      .map(({ id, repoUrl, status, progress }) => ({ id, repoUrl, status, progress }));
    return c.json(all);
  });

// ── Pipeline execution ──

async function runPipeline(reviewId: string, repoUrl: string, branch: string) {
  const meta = getMeta(reviewId);
  let historyStarted = false;
  let synthesisStarted = false;

  try {
    const graph = getReviewerGraph();
    let prevState: Record<string, any> = {};
    let finalState: Record<string, any> | null = null;

    const stream: AsyncIterable<any> = (await graph.stream(
      { repoUrl, targetBranch: branch },
      { streamMode: "values" }
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    )) as any;

    for await (const state of stream) {
      finalState = state;

      // -- collectData completed --
      if (state.commitsRaw?.length && !prevState.commitsRaw?.length) {
        emitProgress(meta, reviewId, "stage", "collectData", 0.10, `Commits carregados: ${state.commitsRaw.length}`);
      }

      // -- analyzeProject completed --
      const hasProjectProfile = Object.keys(state.projectProfile ?? {}).length > 0;
      const hadProjectProfile = Object.keys(prevState.projectProfile ?? {}).length > 0;
      if (hasProjectProfile && !hadProjectProfile) {
        emitProgress(meta, reviewId, "stage", "analyzeProject", 0.20, "Contexto inicial do projeto concluido");

        const totalContribs = state.contributorsOfInterest?.length ?? 0;
        if (totalContribs > 0) {
          emitProgress(meta, reviewId, "stage", "profileContributor", 0.20, `0/${totalContribs} colaboradores concluidos`);
        } else {
          historyStarted = true;
          emitProgress(meta, reviewId, "stage", "analyzeProjectHistory", 0.45, "Iniciando reconstrução do historico do time");
        }
      }

      // -- profileContributor worker(s) completed --
      const prevProfCount = prevState.contributorProfiles?.length ?? 0;
      const currProfCount = state.contributorProfiles?.length ?? 0;
      if (currProfCount > prevProfCount) {
        const totalContribs = state.contributorsOfInterest?.length ?? 0;
        for (let i = prevProfCount; i < currProfCount; i++) {
          const done = i + 1;
          const prog =
            0.20 + (done / Math.max(totalContribs, 1)) * 0.30;
          emitProgress(
            meta,
            reviewId,
            "workerProgress",
            "profileContributor",
            Math.min(prog, 0.50),
            `${done}/${totalContribs || "?"} colaboradores concluidos`
          );
        }

        if (!historyStarted && totalContribs > 0 && currProfCount >= totalContribs) {
          historyStarted = true;
          emitProgress(meta, reviewId, "stage", "analyzeProjectHistory", 0.45, "Iniciando reconstrução do historico do time");
        }
      }

      // -- analyzeProjectHistory completed --
      const prevPhaseCount = prevState.projectProfile?.developmentPhases?.length ?? 0;
      const currPhaseCount = state.projectProfile?.developmentPhases?.length ?? 0;
      const prevHistoryFeatures = prevState.featureTimeline?.length ?? 0;
      const currHistoryFeatures = state.featureTimeline?.length ?? 0;
      const prevCollaboration = prevState.projectProfile?.collaborationSummary ?? "";
      const currCollaboration = state.projectProfile?.collaborationSummary ?? "";

      if (
        currPhaseCount > prevPhaseCount
        || currHistoryFeatures > prevHistoryFeatures
        || (!!currCollaboration && currCollaboration !== prevCollaboration)
      ) {
        emitProgress(meta, reviewId, "stage", "analyzeProjectHistory", 0.50, "Historico do time consolidado");
      }

      // -- dispatchContributionMetrics completed --
      if (state.preparedContributions && !prevState.preparedContributions) {
        const totalPrepared = state.preparedContributions?.length ?? 0;
        emitProgress(meta, reviewId, "stage", "dispatchContributionMetrics", 0.55, `${totalPrepared} contribuições-chave selecionadas`);
        if (totalPrepared > 0) {
          emitProgress(meta, reviewId, "stage", "metricContribution", 0.55, `0/${totalPrepared} contribuições concluidas`);
        } else {
          synthesisStarted = true;
          emitProgress(meta, reviewId, "stage", "synthesizeReport", 0.90, "Iniciando síntese final");
        }
      }

      // -- metricContribution worker(s) completed --
      const prevMetCount = prevState.contributionMetrics?.length ?? 0;
      const currMetCount = state.contributionMetrics?.length ?? 0;
      if (currMetCount > prevMetCount) {
        const totalMet = state.preparedContributions?.length ?? 0;
        for (let i = prevMetCount; i < currMetCount; i++) {
          const done = i + 1;
          const prog =
            0.55 + (done / Math.max(totalMet, 1)) * 0.35;
          emitProgress(
            meta,
            reviewId,
            "workerProgress",
            "metricContribution",
            Math.min(prog, 0.90),
            `${done}/${totalMet || "?"} contribuições concluidas`
          );
        }

        if (!synthesisStarted && totalMet > 0 && currMetCount >= totalMet) {
          synthesisStarted = true;
          emitProgress(meta, reviewId, "stage", "synthesizeReport", 0.90, "Iniciando síntese final");
        }
      }

      // -- synthesizeReport completed --
      if (state.finalReportMd && !prevState.finalReportMd) {
        emitProgress(meta, reviewId, "stage", "synthesizeReport", 0.95, "Relatório final gerado");
      }

      // -- errors --
      const prevErr = prevState.errors ?? [];
      const currErr = state.errors ?? [];
      if (currErr.length > prevErr.length) {
        const newErrors = currErr.slice(prevErr.length);
        meta.errors.push(...newErrors);
        notify(reviewId, {
          event: "error",
          data: { reviewId, errors: newErrors },
        });
      }

      prevState = state;
    }

    const hasError =
      (finalState?.errors?.length ?? 0) > 0;

    if (hasError) {
      meta.status = "error";
      notify(reviewId, {
        event: "error",
        data: { reviewId, errors: meta.errors },
      });
    } else {
      meta.status = "done";
      meta.progress = 1;
      meta.result = {
        finalReportMd: finalState?.finalReportMd,
        finalReportJson: finalState?.finalReportJson,
        repoPath: finalState?.repoPath,
      };
      notify(reviewId, {
        event: "complete",
        data: { reviewId, progress: 1.0 },
      });
    }
  } catch (err: any) {
    meta.status = "error";
    meta.errors.push(err?.message ?? String(err));
    notify(reviewId, {
      event: "error",
      data: { reviewId, errors: meta.errors },
    });
  }
}
