import type { GraphNode } from "@langchain/langgraph";
import { ReviewerStateSchema } from "@reviewer/core";

export const handleError: GraphNode<typeof ReviewerStateSchema.State> = async (state) => {
  console.error("Pipeline errors:", state.errors);
  return {
    finalReportMd: `# Pipeline Error\n\n${(state.errors ?? []).map((e: string) => `- ${e}`).join("\n")}`,
    finalReportJson: { error: true, errors: state.errors },
    progress: 1.0,
  };
};
