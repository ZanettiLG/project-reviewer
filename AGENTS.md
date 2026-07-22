# AGENTS.md — Reviewer Project

> **AI coding agent instructions** — Always-on guidelines for GitHub Copilot and other coding agents working in this repository.

## Project Identity

**Reviewer** is a codebase review pipeline that performs quantitative and qualitative analysis of software projects. It understands the project, profiles contributors through the timeline, metrics each significant contribution, and synthesizes a final report with cross-referenced findings.

| Attribute       | Value                                                       |
| --------------- | ----------------------------------------------------------- |
| **Runtime**     | Node.js 22+, TypeScript 5.7+                                |
| **Architecture**| Monorepo (npm workspaces)                                   |
| **Paradigm**    | Agent pipeline — LangGraph.js StateGraph + LangChain agents |
| **LLM**         | OpenCode Go (DeepSeek V4 Flash), OpenAI-compatible API      |
| **Frontend**    | React 19 + Vite + TailwindCSS + Recharts                    |
| **Server**      | Hono + SSE streaming                                        |
| **CLI**         | Commander.js                                                |
| **Testing**     | Vitest                                                      |
| **Git**         | simple-git + Octokit (GitHub REST API)                      |

## Quick Reference

| Need                              | Read                                          |
| --------------------------------- | --------------------------------------------- |
| Project architecture & pipeline   | [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)        |
| Plan system conventions           | [`.github/instructions/plan-system.instructions.md`](./.github/instructions/plan-system.instructions.md) |
| Copilot harness conventions       | [`.github/copilot-instructions.md`](./.github/copilot-instructions.md) |
| Pipeline workflow (Plan→Review)   | [`.github/instructions/pipeline-workflow.instructions.md`](./.github/instructions/pipeline-workflow.instructions.md) |
| Project organization & structure  | [`.github/instructions/project-organization.instructions.md`](./.github/instructions/project-organization.instructions.md) |
| Tool usage rules                  | [`.github/instructions/tool-usage.instructions.md`](./.github/instructions/tool-usage.instructions.md) |
| Environment variables             | [`.env.example`](./.env.example)              |

## Harness Architecture

This project uses a **Plan → Implement → Review** pipeline orchestrated by the Copilot harness:

```
User Request → Orchestrator → Issue → Branch → Planner → Implementer → Reviewer → PR
```

### Customization Primitives

| Primitive              | Location                 | Purpose                                    |
| ---------------------- | ------------------------ | ------------------------------------------ |
| **Agent Instructions** | `AGENTS.md` (this file)  | Global always-on guidelines                |
| **File Instructions**  | `.github/instructions/`  | Per-filetype rules with `applyTo` patterns |
| **Custom Agents**      | `.github/agents/`        | Specialized personas (planner, implementer, reviewer, etc.) |
| **Prompts**            | `.github/prompts/`       | Slash commands (`/start-bugfix`, `/start-feature`, etc.) |
| **Skills**             | `.github/skills/`        | Reusable domain workflows (aesthetic, backend, devops, etc.) |
| **Hooks**              | `.github/hooks/`         | Deterministic lifecycle automation         |

### Available Agents

| Agent                    | Role                                          |
| ------------------------ | --------------------------------------------- |
| `engineer`               | Entry point — decomposes requests into workflows |
| `orchestrator`           | Coordinates the Plan→Implement→Review cycle   |
| `planner`                | Read-only analysis and implementation planning |
| `implementer`            | Code execution following the plan             |
| `reviewer`               | Diff analysis against 10 quality dimensions   |
| `task-researcher`        | Read-only codebase exploration and research   |
| `task-browser`           | Web navigation, inspection, and screenshots   |
| `layout-designer`        | UI/UX review and aesthetic improvement        |
| `performance-auditor`    | Performance analysis and optimization         |
| `refactor-css`           | CSS refactoring and design token consistency  |
| `content-creator`        | Content and copy creation                     |
| `harness-engineer`       | Harness auditing and iterative refinement     |

### Available Prompts (Slash Commands)

| Prompt              | Purpose                          |
| ------------------- | -------------------------------- |
| `/start-bugfix`     | Start a bug fix pipeline         |
| `/start-feature`    | Start a feature implementation   |
| `/start-improvement`| Start an improvement/refactoring |
| `/start-research`   | Start a research/spike           |
| `/review`           | Request a code review            |

## Universal Conventions

### Git & PRs

- **NEVER merge directly to `main`** — ALWAYS create a Pull Request
- PR-only mainline: every change lands on `main` through a PR
- Conventional Commits: `fix:`, `feat:`, `improve:`, `harness:`, `docs:`
- Branch naming: `{type}/{short-description}` (e.g., `fix/header-colors`)

### Tool Usage

- **ALWAYS use `vscode/askQuestions`** for user communication — NEVER plain text questions
- **ALWAYS use `manage_todo_list`** for tasks with 3+ steps — 1 in-progress at a time
- Prefer specialized agents for pipeline tasks via `runSubagent`
- Use `/memories/session/` for pipeline state tracking

### Quality

- Run `npm run build` (or `npm run typecheck`) before committing — CI gate
- Run `npm test` for changes that affect logic
- ALL secrets in `.env` — NEVER hardcode tokens or API keys

### Directory Conventions

| Path              | Purpose                          | Edit?   |
| ----------------- | -------------------------------- | ------- |
| `packages/*/src/` | Source code                      | ✅ Yes  |
| `packages/*/__tests__/` | Test files                 | ✅ Yes  |
| `reviewer-output/`| Generated review reports         | ❌ No   |
| `.github/`        | Harness system + CI/CD           | ✅ Yes  |
| `.plans/`         | Implementation plans per issue   | ✅ Yes  |
| `node_modules/`   | Dependencies                     | ❌ No   |

## Project Scripts

```bash
npm run build          # Build all packages (tsc -b)
npm run test           # Run tests (vitest)
npm run typecheck      # Type-check without emitting
npm run dev:server     # Start Hono dev server
npm run dev:web        # Start Vite dev server (React)
npm run cli            # Run CLI tool
```

## Setup

```bash
cp .env.example .env
# Fill in: REVIEWER_LLM_API_KEY, REVIEWER_GITHUB_TOKEN, REVIEWER_LANGSMITH_API_KEY
npm install
npm run build
```

See [`.env.example`](./.env.example) for all configuration options.
