#!/usr/bin/env node
import { Command } from "commander";
import { getReviewerGraph } from "@reviewer/pipeline";
import * as fs from "fs/promises";
import * as path from "path";
import { clearLine, cursorTo } from "readline";

const STAGE_LABELS: Record<string, string> = {
  collectData: "Coletando dados",
  analyzeProject: "Entendendo o projeto",
  profileContributor: "Analisando colaboradores",
  analyzeProjectHistory: "Reconstruindo o historico",
  dispatchContributionMetrics: "Preparando contribuicoes-chave",
  metricContribution: "Analisando contribuicoes-chave",
  synthesizeReport: "Gerando relatorio final",
};

type CliProgressState = {
  stage: string;
  progress: number;
  detail: string;
  startedAt: number;
};

type CliStageMarkers = {
  historyStarted: boolean;
  synthesisStarted: boolean;
};

function stageLabel(stage: string): string {
  return STAGE_LABELS[stage] ?? (stage || "Aguardando");
}

function formatElapsed(startedAt: number): string {
  const elapsedSeconds = Math.max(0, Math.floor((Date.now() - startedAt) / 1000));
  const minutes = Math.floor(elapsedSeconds / 60);
  const seconds = elapsedSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatProgressBar(progress: number, width = 24): string {
  const clamped = Math.max(0, Math.min(1, progress));
  const filled = Math.round(clamped * width);
  return `[${"#".repeat(filled)}${"-".repeat(width - filled)}]`;
}

function renderProgress(state: CliProgressState, frame = "-") {
  const label = stageLabel(state.stage);
  const percent = `${Math.round(Math.max(0, Math.min(1, state.progress)) * 100)}%`;
  const detail = state.detail ? ` | ${state.detail}` : "";
  const line = `${frame} ${formatProgressBar(state.progress)} ${percent} | ${label}${detail} | ${formatElapsed(state.startedAt)}`;

  if (!process.stderr.isTTY) {
    return;
  }

  clearLine(process.stderr, 0);
  cursorTo(process.stderr, 0);
  process.stderr.write(line);
}

function flushProgressLine() {
  if (!process.stderr.isTTY) return;
  clearLine(process.stderr, 0);
  cursorTo(process.stderr, 0);
}

function updateProgress(progressState: CliProgressState, stage: string, progress: number, detail = "") {
  progressState.stage = stage;
  progressState.progress = progress;
  progressState.detail = detail;

  if (!process.stderr.isTTY) {
    process.stderr.write(`- ${stageLabel(stage)} (${Math.round(progress * 100)}%)${detail ? `: ${detail}` : ""}\n`);
  }
}

function detectProgressUpdates(
  state: Record<string, any>,
  prevState: Record<string, any>,
  progressState: CliProgressState,
  markers: CliStageMarkers,
) {
  if (state.commitsRaw?.length && !prevState.commitsRaw?.length) {
    updateProgress(progressState, "collectData", 0.10, `Commits carregados: ${state.commitsRaw.length}`);
  }

  const hasProjectProfile = Object.keys(state.projectProfile ?? {}).length > 0;
  const hadProjectProfile = Object.keys(prevState.projectProfile ?? {}).length > 0;
  if (hasProjectProfile && !hadProjectProfile) {
    updateProgress(progressState, "analyzeProject", 0.20, "Contexto inicial do projeto concluido");

    const totalContribs = state.contributorsOfInterest?.length ?? 0;
    if (totalContribs > 0) {
      updateProgress(progressState, "profileContributor", 0.20, `0/${totalContribs} colaboradores concluidos`);
    } else {
      markers.historyStarted = true;
      updateProgress(progressState, "analyzeProjectHistory", 0.45, "Iniciando reconstrução do historico do time");
    }
  }

  const prevProfCount = prevState.contributorProfiles?.length ?? 0;
  const currProfCount = state.contributorProfiles?.length ?? 0;
  if (currProfCount > prevProfCount) {
    const totalContribs = state.contributorsOfInterest?.length ?? 0;
    const done = currProfCount;
    const progress = 0.20 + (done / Math.max(totalContribs, 1)) * 0.30;
    updateProgress(
      progressState,
      "profileContributor",
      Math.min(progress, 0.50),
      `${done}/${totalContribs || "?"} colaboradores concluidos`
    );

    if (!markers.historyStarted && totalContribs > 0 && currProfCount >= totalContribs) {
      markers.historyStarted = true;
      updateProgress(progressState, "analyzeProjectHistory", 0.45, "Iniciando reconstrução do historico do time");
    }
  }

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
    updateProgress(progressState, "analyzeProjectHistory", 0.50, "Historico do time consolidado");
  }

  if (state.preparedContributions && !prevState.preparedContributions) {
    const totalMet = state.preparedContributions?.length ?? 0;
    updateProgress(progressState, "dispatchContributionMetrics", 0.55, `${totalMet} contribuições-chave selecionadas`);
    if (totalMet > 0) {
      updateProgress(progressState, "metricContribution", 0.55, `0/${totalMet} contribuições concluidas`);
    } else {
      markers.synthesisStarted = true;
      updateProgress(progressState, "synthesizeReport", 0.90, "Iniciando síntese final");
    }
  }

  const prevMetCount = prevState.contributionMetrics?.length ?? 0;
  const currMetCount = state.contributionMetrics?.length ?? 0;
  if (currMetCount > prevMetCount) {
    const totalMet = state.preparedContributions?.length ?? 0;
    const done = currMetCount;
    const progress = 0.55 + (done / Math.max(totalMet, 1)) * 0.35;
    updateProgress(
      progressState,
      "metricContribution",
      Math.min(progress, 0.90),
      `${done}/${totalMet || "?"} contribuições concluidas`
    );

    if (!markers.synthesisStarted && totalMet > 0 && currMetCount >= totalMet) {
      markers.synthesisStarted = true;
      updateProgress(progressState, "synthesizeReport", 0.90, "Iniciando síntese final");
    }
  }

  if (state.finalReportMd && !prevState.finalReportMd) {
    updateProgress(progressState, "synthesizeReport", 0.95, "Relatório final gerado");
  }
}

const program = new Command();

program
  .name("reviewer")
  .description("Codebase analysis pipeline via AI agents")
  .version("0.1.0");

program
  .command("run")
  .description("Run a full codebase review")
  .requiredOption("-r, --repo <url>", "GitHub repository URL")
  .option("-b, --branch <name>", "Target branch", "main")
  .option("-o, --output <dir>", "Output directory", "./reviewer-output")
  .option("--json", "Output JSON only")
  .action(async (options) => {
    process.stderr.write(`\n🔍 Reviewing: ${options.repo} (${options.branch})\n`);
    process.stderr.write("   This may take a few minutes...\n\n");

    const graph = getReviewerGraph();
    const progressState: CliProgressState = {
      stage: "collectData",
      progress: 0,
      detail: "Inicializando pipeline",
      startedAt: Date.now(),
    };
    const spinnerFrames = ["-", "\\", "|", "/"];
    let spinnerIndex = 0;
    let prevState: Record<string, any> = {};
    let finalState: Record<string, any> | null = null;
    const markers: CliStageMarkers = {
      historyStarted: false,
      synthesisStarted: false,
    };

    renderProgress(progressState, spinnerFrames[spinnerIndex]);
    const spinner = setInterval(() => {
      spinnerIndex = (spinnerIndex + 1) % spinnerFrames.length;
      renderProgress(progressState, spinnerFrames[spinnerIndex]);
    }, 120);

    try {
      const stream: AsyncIterable<any> = (await graph.stream(
        {
          repoUrl: options.repo,
          targetBranch: options.branch,
        },
        { streamMode: "values" }
      )) as any;

      for await (const state of stream) {
        finalState = state;
        detectProgressUpdates(state, prevState, progressState, markers);
        prevState = state;
      }
    } finally {
      clearInterval(spinner);
      flushProgressLine();
    }

    const result = finalState ?? {};

    // Create output directory
    const repoName = options.repo.split("/").pop()?.replace(".git", "") ?? "repo";
    const date = new Date().toISOString().toLocaleLowerCase();
    const outDir = path.join(options.output, `${repoName}-${date}`);
    await fs.mkdir(outDir, { recursive: true });

    const r = result as any;
    const mdContent = r.finalReportMd ?? "# No report generated";
    const jsonContent = r.finalReportJson ?? {};

    if ((r.errors?.length ?? 0) > 0) {
      process.stderr.write(`❌ Pipeline finished with errors:\n${(r.errors ?? []).map((error: string) => `- ${error}`).join("\n")}\n`);
    } else {
      process.stderr.write(`✅ Review completed in ${formatElapsed(progressState.startedAt)}\n`);
    }

    if (!options.json) {
      // Write both
      await fs.writeFile(path.join(outDir, `${repoName}-review.md`), mdContent, "utf-8");
      await fs.writeFile(
        path.join(outDir, `${repoName}-review.json`),
        JSON.stringify(jsonContent, null, 2),
        "utf-8"
      );
      console.log(mdContent.slice(0, 2000));
      console.log(`\n\n📄 Full report saved to: ${outDir}/`);
    } else {
      console.log(JSON.stringify(jsonContent, null, 2));
    }

    // Cleanup
    if (r.repoPath) {
      await fs.rm(r.repoPath, { recursive: true, force: true }).catch(() => {});
    }
  });

program.parse(process.argv);
