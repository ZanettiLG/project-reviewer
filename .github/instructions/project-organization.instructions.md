---
description: "Use when: navigating the project structure, adding new files/directories, understanding the tech stack layout, or refactoring folder organization. Covers src/ structure, build conventions, naming, and dependency rules."
applyTo: "src/**"
---

# Project Organization — Reviewer (TypeScript Monorepo)

## 1. Directory Structure

```
reviewer/
├── packages/                       # 🔧 Source packages (npm workspaces)
│   ├── core/                       # Schemas, config, state definitions
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts            # Public API re-exports
│   │       ├── config.ts           # Environment config (REVIEWER_*)
│   │       ├── state.ts            # StateSchema & reducer definitions
│   │       ├── models/             # Zod schemas for all entities
│   │       └── __tests__/          # Core unit tests
│   ├── pipeline/                   # LangGraph graph, analysis agents, collection
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts            # Public API: buildReviewerGraph()
│   │       ├── graph.ts            # StateGraph definition + nodes + edges
│   │       ├── concurrency.ts      # Worker throttling (p-limit)
│   │       ├── error.ts            # Retry policies, error handling
│   │       ├── limits.ts           # Pipeline limits & constraints
│   │       ├── path-utils.ts       # File path utilities
│   │       ├── analysis/           # Stage 1-4 LLM analysis nodes
│   │       │   ├── project.ts      # Stage 1: ProjectProfile
│   │       │   ├── contributor.ts  # Stage 2: ContributorProfile
│   │       │   ├── contribution.ts # Stage 3: ContributionMetric
│   │       │   └── synthesis.ts    # Stage 4: Report synthesis
│   │       ├── collection/         # Stage 0: Data collection
│   │       │   ├── git-client.ts   # simple-git wrapper
│   │       │   ├── github-client.ts# Octokit wrapper
│   │       │   ├── config-parser.ts# Repo config parsing
│   │       │   ├── linker.ts       # commit↔PR↔issue↔release linking
│   │       │   ├── pre-metrics.ts  # Deterministic pre-computed metrics
│   │       │   ├── agent-traces.ts # Coding agent trace ingestion
│   │       │   └── classifier.ts   # Commit scoring & triage
│   │       ├── prompts/            # System prompts for LLM stages
│   │       └── __tests__/          # Pipeline unit tests
│   ├── cli/                        # Commander.js CLI
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       └── index.ts            # CLI entry: run, config commands
│   ├── server/                     # Hono API server
│   │   ├── package.json
│   │   ├── tsconfig.json
│   │   └── src/
│   │       ├── index.ts            # Server entry
│   │       └── routes/             # API routes
│   └── web/                        # React frontend (Vite + TailwindCSS)
│       ├── index.html
│       ├── package.json
│       ├── tsconfig.json
│       ├── vite.config.ts
│       └── src/
│           ├── main.tsx            # React entry
│           ├── App.tsx             # Root component
│           ├── index.css           # TailwindCSS imports
│           ├── components/         # React components
│           └── hooks/              # Custom hooks
├── tests/                          # Integration tests & fixtures
│   ├── pipeline/                   # Pipeline integration tests
│   │   ├── analysis/
│   │   ├── collection/
│   │   └── test-data/              # Mock repo data
├── reviewer-output/                # Generated review reports (DO NOT version)
├── .github/                        # Copilot harness + CI/CD
│   ├── agents/                     # Custom agent personas (*.agent.md)
│   ├── instructions/               # Per-filetype rules (*.instructions.md)
│   │   ├── pipeline-workflow.instructions.md
│   │   ├── plan-system.instructions.md
│   │   ├── project-organization.instructions.md
│   │   └── tool-usage.instructions.md
│   ├── prompts/                    # Slash command definitions (*.prompt.md)
│   ├── skills/                     # Reusable domain workflows
│   ├── hooks/                      # Lifecycle hooks
│   └── workflows/                  # GitHub Actions CI/CD
├── .plans/                         # Implementation plans per issue
├── AGENTS.md                       # AI coding agent guidelines
├── README.md                       # Project documentation
├── docs/                           # Detailed technical documentation
│   └── ARCHITECTURE.md             # Full pipeline architecture spec
├── package.json                    # Root workspace config
├── tsconfig.base.json              # Shared TypeScript config
├── tsconfig.json                   # Root TypeScript config (references)
├── vitest.config.ts                # Test runner config
└── .env.example                    # Environment variables template
```

### Directory Conventions

| Path                    | Purpose                        | Edit?             |
| ----------------------- | ------------------------------ | ----------------- |
| `packages/*/src/`       | Source code for each package   | ✅ Yes            |
| `packages/*/__tests__/` | Unit tests (co-located)        | ✅ Yes            |
| `tests/`                | Integration tests & fixtures   | ✅ Yes            |
| `reviewer-output/`      | Generated review reports       | ❌ No — generated |
| `.github/`              | Harness system + CI/CD         | ✅ Yes            |
| `.plans/`               | Implementation plans per issue | ✅ Yes            |
| `node_modules/`         | Dependencies                   | ❌ No             |

## 2. Tech Stack

| Layer               | Technology                     | Package              |
| ------------------- | ------------------------------ | -------------------- |
| **Runtime**         | Node.js 22+                    | —                    |
| **Language**        | TypeScript 5.7+                | all                  |
| **Monorepo**        | npm workspaces                 | root                 |
| **Orchestration**   | LangGraph.js (StateGraph)      | `@reviewer/pipeline` |
| **Agent Framework** | LangChain.js (createAgent)     | `@reviewer/pipeline` |
| **LLM Client**      | @langchain/openai (ChatOpenAI) | `@reviewer/pipeline` |
| **Schemas**         | Zod                            | `@reviewer/core`     |
| **Git**             | simple-git                     | `@reviewer/pipeline` |
| **GitHub API**      | @octokit/rest + throttling     | `@reviewer/pipeline` |
| **CLI**             | Commander.js                   | `@reviewer/cli`      |
| **Server**          | Hono + SSE                     | `@reviewer/server`   |
| **Frontend**        | React 19 + Vite + TailwindCSS  | `@reviewer/web`      |
| **Charts**          | Recharts                       | `@reviewer/web`      |
| **State Mgmt**      | @tanstack/react-query          | `@reviewer/web`      |
| **Observability**   | LangSmith                      | `@reviewer/pipeline` |
| **Testing**         | Vitest                         | all                  |

## 3. Scripts

```bash
# Root (monorepo)
npm run build          # tsc -b (build all packages)
npm run test           # vitest run
npm run test:watch     # vitest (watch mode)
npm run test:coverage  # vitest run --coverage
npm run typecheck      # tsc -b --noEmit
npm run clean          # tsc -b --clean
npm run dev:server     # npm run dev -w @reviewer/server
npm run dev:web        # npm run dev -w @reviewer/web
npm run cli            # node packages/cli/dist/index.js
```

## 4. Code Conventions

### Monorepo

- Each package in `packages/` has its own `package.json` and `tsconfig.json`
- Root `tsconfig.json` uses TypeScript project references
- Package naming: `@reviewer/<name>` (e.g., `@reviewer/core`, `@reviewer/pipeline`)
- Imports from sibling packages use the package name: `import { ... } from '@reviewer/core'`

### TypeScript

- Strict mode enabled in `tsconfig.base.json`
- Prefer `interface` over `type` for object shapes (extensibility)
- Use `z.infer<typeof schema>` for Zod-derived types
- Explicit return types on public API functions

### LangGraph

- All state fields use TypeScript types via StateSchema
- Nodes are async functions receiving state + returning partial state
- Fan-out uses `Send` API for parallel worker dispatch
- Reducers use `ReducedValue` with `concat` for array accumulation

### Agents (LangChain)

- Every agent uses `createAgent()` — no legacy patterns
- Every agent uses `model.withStructuredOutput(zodSchema)` — no manual JSON parsing
- Agents are stateless (no checkpointer) — context flows via structured data
- Agents are created fresh per invocation (handoff pattern)

### Naming

- Files: kebab-case (`git-client.ts`, `path-utils.ts`)
- Packages: kebab-case (`@reviewer/core`)
- Functions: camelCase (`buildReviewerGraph`, `analyzeProject`)
- Types/Interfaces: PascalCase (`ProjectProfile`, `ContributorProfile`)
- Environment vars: UPPER*SNAKE_CASE with `REVIEWER*` prefix
- Test files: `*.test.ts` alongside source

### Dependency Rules (Import Direction)

```
packages/core/      ← no internal deps (leaf package)
packages/pipeline/  ← imports core
packages/cli/       ← imports core, pipeline
packages/server/    ← imports core, pipeline
packages/web/       ← calls server API (HTTP), no direct package imports
```

- **`core` never imports other packages** — it's the foundation
- **`pipeline` imports only `core`** — business logic layer
- **`cli` and `server` import `core` + `pipeline`** — entry points
- **`web` communicates via HTTP** — loose coupling with server
- **No circular dependencies** between packages

## 5. Pipeline Stages

| Stage          | Node Function        | Type                   | Concurrency              |
| -------------- | -------------------- | ---------------------- | ------------------------ |
| 0 — Collect    | `collectData`        | Deterministic (no LLM) | Sequential               |
| 1 — Understand | `analyzeProject`     | LLM (single agent)     | Sequential               |
| 2 — Profiles   | `profileContributor` | LLM (×N workers)       | Fan-out parallel (max 5) |
| 3 — Metrics    | `metricContribution` | LLM (×M workers)       | Fan-out parallel (max 5) |
| 4 — Synthesize | `synthesizeReport`   | LLM (single agent)     | Sequential               |

## 6. Limits and Constraints

| Aspect                | Limit            | Reason                    |
| --------------------- | ---------------- | ------------------------- |
| Parallel workers      | 5 concurrent     | API rate limiting         |
| Stage 2 profiles      | 20 max           | Cost & time               |
| Stage 3 metrics       | 100 max          | Cost & time               |
| Stage 4 findings      | 20 max           | Report readability        |
| Review iterations     | 3 max            | Pipeline efficiency       |
| LLM context per agent | ~4K tokens input | DeepSeek Flash efficiency |
| Diff truncation       | 8K characters    | Token budget              |
