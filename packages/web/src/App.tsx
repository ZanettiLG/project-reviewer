import { useState } from "react";
import { useStartReview, useReviewStream, useReportData } from "./hooks/useReview.js";

export default function App() {
  const [repoUrl, setRepoUrl] = useState("");
  const [branch, setBranch] = useState("main");
  const { reviewId, start, isStarting } = useStartReview();
  const { progress, isComplete, errors: streamErrors } = useReviewStream(reviewId);
  const { markdown, data: reportData, isLoading: reportLoading } = useReportData(isComplete ? reviewId : null);

  const [activeTab, setActiveTab] = useState("overview");

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!repoUrl) return;
    await start(repoUrl, branch);
  };

  const stageLabel = (stage: string) => {
    const labels: Record<string, string> = {
      collectData: "Collecting data",
      analyzeProject: "Understanding project",
      profileContributor: "Profiling contributors",
      analyzeProjectHistory: "Reconstructing team history",
      dispatchContributionMetrics: "Preparing metrics",
      metricContribution: "Analyzing contributions",
      synthesizeReport: "Generating report",
    };
    return labels[stage] ?? stage;
  };

  return (
    <div className="min-h-screen bg-gray-950 text-gray-100">
      <header className="border-b border-gray-800 px-6 py-4">
        <h1 className="text-xl font-bold tracking-tight">Reviewer</h1>
        <p className="text-sm text-gray-400">Codebase Analysis Pipeline</p>
      </header>

      <main className="mx-auto max-w-5xl px-6 py-8">
        {/* Input form */}
        <form onSubmit={handleSubmit} className="mb-8 flex gap-3">
          <input
            className="flex-1 rounded-lg bg-gray-900 px-4 py-3 text-sm border border-gray-700 focus:border-blue-500 focus:outline-none"
            placeholder="https://github.com/org/repo"
            value={repoUrl}
            onChange={(e) => setRepoUrl(e.target.value)}
          />
          <input
            className="w-32 rounded-lg bg-gray-900 px-4 py-3 text-sm border border-gray-700 focus:border-blue-500 focus:outline-none"
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
          />
          <button
            type="submit"
            disabled={isStarting || !repoUrl}
            className="rounded-lg bg-blue-600 px-6 py-3 text-sm font-medium hover:bg-blue-500 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            {isStarting ? "Starting..." : "Run"}
          </button>
        </form>

        {/* Progress */}
        {reviewId && !isComplete && progress && (
          <div className="mb-8 rounded-lg border border-gray-800 bg-gray-900/50 p-5">
            <div className="flex items-center justify-between mb-2">
              <span className="text-sm font-medium">{stageLabel(progress.stage)}</span>
              <span className="text-sm text-gray-400">{Math.round(progress.progress * 100)}%</span>
            </div>
            <div className="h-2 rounded-full bg-gray-800">
              <div
                className="h-2 rounded-full bg-blue-500 transition-all duration-500"
                style={{ width: `${progress.progress * 100}%` }}
              />
            </div>
            {progress.detail && (
              <p className="mt-3 text-sm text-gray-400">{progress.detail}</p>
            )}
          </div>
        )}

        {/* Errors */}
        {streamErrors.length > 0 && (
          <div className="mb-8 rounded-lg border border-red-800 bg-red-900/30 p-4">
            <p className="text-sm font-medium text-red-400">Errors</p>
            {streamErrors.map((e, i) => (
              <p key={i} className="mt-1 text-sm text-red-300">{e}</p>
            ))}
          </div>
        )}

        {/* Report tabs */}
        {isComplete && (
          <div>
            <div className="mb-4 flex gap-1 border-b border-gray-800">
              {["overview", "report", "metrics"].map((tab) => (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`px-4 py-2 text-sm font-medium capitalize transition-colors ${
                    activeTab === tab
                      ? "border-b-2 border-blue-500 text-blue-400"
                      : "text-gray-500 hover:text-gray-300"
                  }`}
                >
                  {tab}
                </button>
              ))}
            </div>

            {activeTab === "report" && (
              <div className="prose prose-invert prose-sm max-w-none rounded-lg border border-gray-800 bg-gray-900/50 p-6">
                {reportLoading ? (
                  <p className="text-gray-400">Loading report...</p>
                ) : (
                  markdown?.split("\n").map((line, i) =>
                    line.startsWith("# ") ? (
                      <h1 key={i} className="text-2xl font-bold mt-6 first:mt-0">{line.slice(2)}</h1>
                    ) : line.startsWith("## ") ? (
                      <h2 key={i} className="text-xl font-bold mt-5 text-gray-200">{line.slice(3)}</h2>
                    ) : line.startsWith("### ") ? (
                      <h3 key={i} className="text-lg font-semibold mt-4 text-gray-300">{line.slice(4)}</h3>
                    ) : line.startsWith("**") ? (
                      <p key={i} className="mt-2 text-gray-300 font-medium">{line}</p>
                    ) : (
                      <p key={i} className="mt-1 text-gray-400">{line}</p>
                    )
                  )
                )}
              </div>
            )}

            {activeTab === "overview" && (
              <div className="rounded-lg border border-gray-800 bg-gray-900/50 p-6">
                <h2 className="text-lg font-bold mb-4">Review Complete</h2>
                <p className="text-gray-400">
                  Analysis finished successfully. View the <button className="text-blue-400 underline" onClick={() => setActiveTab("report")}>full report</button> or check the metrics tab.
                </p>
              </div>
            )}

            {activeTab === "metrics" && (
              <MetricsTab data={reportData as any} />
            )}
          </div>
        )}

        {!reviewId && !progress && (
          <div className="rounded-lg border border-gray-800 bg-gray-900/30 p-8 text-center">
            <p className="text-gray-500">Enter a repository URL above to start analysis.</p>
          </div>
        )}
      </main>
    </div>
  );
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-gray-800 bg-gray-900/50 p-5">
      <h3 className="text-sm font-semibold text-gray-400 uppercase tracking-wider mb-3">{title}</h3>
      {children}
    </div>
  );
}

function MetricsTab({ data }: { data: Record<string, any> | null | undefined }) {
  if (!data) return <p className="text-gray-400">Loading metrics...</p>;

  const m = data.aggregateMetrics as Record<string, any> | undefined;
  if (!m) return <p className="text-gray-400">No aggregate metrics available.</p>;

  const entries = [
    { label: "Contributions", value: m.totalContributionsAnalyzed },
    { label: "Avg files/commit", value: m.avgFilesPerCommit?.toFixed(1) },
    { label: "Avg lines/commit", value: m.avgLinesPerCommit?.toFixed(0) },
    { label: "Avg test ratio", value: m.avgTestRatio != null ? `${(m.avgTestRatio * 100).toFixed(0)}%` : undefined },
    { label: "Avg PR merge time", value: m.avgPrTimeToMergeHours != null ? `${m.avgPrTimeToMergeHours.toFixed(1)}h` : undefined },
    { label: "Agent assisted", value: m.agentAssistedPercent != null ? `${m.agentAssistedPercent}%` : undefined },
  ];

  return (
    <div className="space-y-6">
      {/* Summary cards */}
      <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
        {entries.filter((e) => e.value != null).map((e) => (
          <Card key={e.label} title={e.label}>
            <p className="text-2xl font-bold">{e.value}</p>
          </Card>
        ))}
      </div>

      {/* Distributions */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[["Quality", m.qualityDistribution], ["Risk", m.riskDistribution], ["Type", m.typeDistribution]].map(
          ([label, dist]) =>
            dist && typeof dist === "object" && Object.keys(dist).length > 0 ? (
              <Card key={label as string} title={`${label} Distribution`}>
                <div className="space-y-1.5">
                  {Object.entries(dist as Record<string, number>).map(([k, v]) => (
                    <div key={k} className="flex items-center justify-between text-sm">
                      <span className="text-gray-400 capitalize">{k}</span>
                      <span className="font-medium">{v}</span>
                    </div>
                  ))}
                </div>
              </Card>
            ) : null
        )}
      </div>

      {/* Top Contributors */}
      {m.topContributorsByQuality?.length > 0 && (
        <Card title="Top Contributors by Quality">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-gray-500 border-b border-gray-800">
                <th className="text-left py-2 pr-4">User</th>
                <th className="text-right py-2">Score</th>
              </tr>
            </thead>
            <tbody>
              {(m.topContributorsByQuality as Array<{ username: string; score: number }>).map((c) => (
                <tr key={c.username} className="border-b border-gray-800/50">
                  <td className="py-2 pr-4 text-gray-300">{c.username}</td>
                  <td className="py-2 text-right font-medium">{c.score.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Top Churn Areas */}
      {m.topChurnAreas?.length > 0 && (
        <Card title="Top Churn Areas">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-gray-500 border-b border-gray-800">
                <th className="text-left py-2 pr-4">Area</th>
                <th className="text-right py-2">Churn</th>
              </tr>
            </thead>
            <tbody>
              {(m.topChurnAreas as Array<{ area: string; churnScore: number }>).map((c) => (
                <tr key={c.area} className="border-b border-gray-800/50">
                  <td className="py-2 pr-4 text-gray-300">{c.area}</td>
                  <td className="py-2 text-right font-medium">{c.churnScore.toFixed(1)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Velocity Trend */}
      {m.velocityTrend?.length > 0 && (
        <Card title="Velocity Trend">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-gray-500 border-b border-gray-800">
                <th className="text-left py-2 pr-4">Period</th>
                <th className="text-right py-2 pr-4">Commits</th>
                <th className="text-right py-2">Lines</th>
              </tr>
            </thead>
            <tbody>
              {(m.velocityTrend as Array<{ period: string; commitCount: number; linesChanged: number }>).map((v) => (
                <tr key={v.period} className="border-b border-gray-800/50">
                  <td className="py-2 pr-4 text-gray-300">{v.period}</td>
                  <td className="py-2 pr-4 text-right">{v.commitCount}</td>
                  <td className="py-2 text-right">{v.linesChanged.toLocaleString()}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {/* Risk Heatmap */}
      {(data.riskHeatmap as Array<Record<string, any>> | undefined)?.length > 0 && (
        <Card title="Risk Heatmap">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {(data.riskHeatmap as Array<{ area: string; riskScore: number; topContributors: string[]; topFindings: string[] }>).map((r) => {
              const color = r.riskScore >= 0.7 ? "bg-red-900/40 border-red-700" :
                           r.riskScore >= 0.4 ? "bg-yellow-900/40 border-yellow-700" :
                           "bg-green-900/40 border-green-700";
              return (
                <div key={r.area} className={`rounded-lg border ${color} p-4`}>
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium text-sm">{r.area}</span>
                    <span className="text-xs font-bold">{r.riskScore.toFixed(2)}</span>
                  </div>
                  {r.topContributors.length > 0 && (
                    <p className="text-xs text-gray-400">Contributors: {r.topContributors.join(", ")}</p>
                  )}
                  {r.topFindings.length > 0 && (
                    <p className="text-xs text-gray-400 mt-1">Findings: {r.topFindings.join(", ")}</p>
                  )}
                </div>
              );
            })}
          </div>
        </Card>
      )}
    </div>
  );
}
