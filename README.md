# Reviewer — Pipeline de Revisão de Codebase

Pipeline de análise quantitativa e qualitativa de codebases de software. Através de dados do Git, GitHub API e agentes de IA, o sistema entende o projeto, traça perfis de colaboradores, métrica cada contribuição significativa e sintetiza um relatório final com cross-referencing.

## Stack

| Camada          | Tecnologia                                    |
| --------------- | --------------------------------------------- |
| Runtime         | Node.js 22+, TypeScript 5.7+                  |
| Orquestração    | LangGraph.js (StateGraph + Send API)          |
| Agentes         | LangChain.js (createAgent + structured output)|
| LLM             | OpenCode Go — DeepSeek V4 Flash               |
| Observabilidade | LangSmith                                     |
| Schemas         | Zod                                           |
| Git             | simple-git + Octokit (GitHub REST API)        |
| CLI             | Commander.js                                  |
| Server          | Hono + SSE streaming                          |
| Frontend        | React 19 + Vite + TailwindCSS + Recharts      |
| Testes          | Vitest                                        |

## Estrutura do Monorepo

```
packages/
├── core/          # Schemas Zod, config, state definitions
├── pipeline/      # LangGraph graph, analysis agents, collection, prompts
├── cli/           # Commander.js CLI interface
├── server/        # Hono server with SSE streaming
└── web/           # React frontend with TailwindCSS
```

## Pré-requisitos

- **Node.js** ≥ 22.0.0
- **npm** ≥ 10
- API key do **OpenCode Go** (ou qualquer endpoint OpenAI-compatible)
- **GitHub token** (para acesso à API)

## Setup Rápido

```bash
# 1. Clone e instale
git clone <repo-url> && cd reviewer
cp .env.example .env
npm install

# 2. Configure o .env
#   REVIEWER_LLM_API_KEY=sk-...
#   REVIEWER_GITHUB_TOKEN=ghp_...
#   REVIEWER_LANGSMITH_API_KEY=lsv2_...  (opcional)

# 3. Build
npm run build

# 4. Execute uma review via CLI
npm run cli -- run <github-repo-url>
```

## Scripts

```bash
npm run build          # Build de todos os pacotes (tsc -b)
npm run test           # Testes (vitest run)
npm run test:watch     # Testes em watch mode
npm run test:coverage  # Testes com cobertura
npm run typecheck      # Verificação de tipos sem emitir
npm run dev:server     # Server Hono em modo dev
npm run dev:web        # Frontend Vite em modo dev
npm run cli            # CLI tool
```

## Pipeline

```
Stage 0: Coleta (código)         → Clone git, GitHub API, linking, triage, pré-metrics
Stage 1: Entendimento (LLM)      → ProjectProfile, FeatureTimeline, KeyContributors
Stage 2: Perfis (LLM ×N paralelo)→ ContributorProfile por colaborador
Stage 3: Métricas (LLM ×M paralelo)→ Quantitative + Qualitative por contribuição
Stage 4: Síntese (LLM)           → Cross-referencing, findings, recomendações
```

Veja [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md) para a especificação completa do pipeline.

## Variáveis de Ambiente

| Variável                      | Default                          | Descrição                       |
| ----------------------------- | -------------------------------- | ------------------------------- |
| `REVIEWER_LLM_PROVIDER`       | `opencode`                       | Provider do LLM                 |
| `REVIEWER_LLM_MODEL`          | `deepseek-v4-flash`              | Modelo                          |
| `REVIEWER_LLM_BASE_URL`       | `https://opencode.ai/zen/go/v1` | Base URL da API                 |
| `REVIEWER_LLM_API_KEY`        | —                                | API key (obrigatório)           |
| `REVIEWER_GITHUB_TOKEN`       | —                                | Token GitHub (obrigatório)      |
| `REVIEWER_LANGSMITH_API_KEY`  | —                                | LangSmith (opcional)            |
| `REVIEWER_CONCURRENCY_MAX_WORKERS` | `5`                         | Workers paralelos máximos       |

Todas as variáveis estão documentadas em [`.env.example`](./.env.example).

## Documentação

| Documento                                                     | Conteúdo                                         |
| ------------------------------------------------------------- | ------------------------------------------------ |
| [`docs/ARCHITECTURE.md`](./docs/ARCHITECTURE.md)                        | Arquitetura completa do pipeline                 |
| [`.github/instructions/plan-system.instructions.md`](./.github/instructions/plan-system.instructions.md) | Sistema de planos por issue                      |
| [`AGENTS.md`](./AGENTS.md)                                    | Instruções para coding agents (Copilot)          |
| [`.github/copilot-instructions.md`](./.github/copilot-instructions.md) | Convenções do harness                   |
| [`.github/instructions/`](./.github/instructions/)            | Regras por tipo de arquivo e ferramenta          |

## Licença

MIT
