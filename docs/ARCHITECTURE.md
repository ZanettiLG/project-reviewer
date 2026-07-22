# Reviewer — Pipeline de Revisão de Codebase

## 1. Visão Geral

O Reviewer é um pipeline de análise quantitativa e qualitativa de codebases de software. Através dos dados e metadados do projeto (GitHub, configurações, **agentes de código**), o sistema:

1. **Entende o projeto** — propósito, arquitetura, stack tecnológica, **linha do tempo de funcionalidades** inferida a partir de commits, PRs, tags, releases e changelogs
2. **Traça perfis de colaboradores através da linha do tempo** — papel, evolução, áreas de especialidade, padrões de contribuição ao longo do ciclo de vida do projeto
3. **Métrica cada contribuição significativa** — separando métricas quantitativas determinísticas (computadas por código) da avaliação qualitativa (LLM), cobrindo qualidade, risco, impacto arquitetural, segurança e cobertura de testes
4. **Sintetiza um relatório final** — cross-referenciando achados (colaborador × feature × risco), com sumário executivo, findings priorizados e recomendações acionáveis

### Stack Tecnológica

| Camada | Tecnologia | Papel |
|--------|-----------|-------|
| Runtime | **Node.js 22+** / **TypeScript 5.7+** | Plataforma base |
| Orquestração | **LangGraph.js** (`StateGraph`) | Máquina de estados, fan-out paralelo, controle de fluxo |
| Agentes de Análise | **LangChain.js** (`createAgent`) | Agentes descartáveis com contexto limpo (handoff) |
| LLM Client | **@langchain/openai** (`ChatOpenAI`) | Cliente OpenAI-compatible para OpenCode Go |
| Observabilidade | **LangSmith** | Tracing de cada nó e cada agente do pipeline |
| LLM | **OpenCode Go** (`deepseek-v4-flash`) | Modelo barato e rápido |
| Schemas | **Zod** | Schemas tipados para structured output de todos os agentes |
| Git | **simple-git** | Clone, log, diff, tags, releases |
| GitHub API | **@octokit/rest** | REST API wrapper |
| CLI | **Commander.js** | Interface de linha de comando |
| API Server | **Hono** | Servidor HTTP leve, TypeScript-first |
| Streaming | **Server-Sent Events (SSE)** | Progresso em tempo real |
| Frontend | **React 19** + **Vite** + **TailwindCSS** | Interface web |
| Frontend Data | **@tanstack/react-query** | Gerenciamento de estado do servidor |
| Charts | **recharts** | Gráficos de distribuição, tendências, heatmaps |
| Testes | **Vitest** | Test runner |

---

## 2. Princípios de Design

### 2.1 Handoff — Contexto Limpo por Responsabilidade

Cada estágio que usa LLM cria um `createAgent()` **novo e descartável**. O agente recebe **apenas** os dados estritamente necessários para sua tarefa e devolve structured output (Zod). Nenhum histórico de conversa é carregado entre estágios. Nenhum agente usa `checkpointer` — são stateless por definição.

O **orquestrador** (StateGraph) gerencia o fluxo de dados entre estágios. Cada agente é um "micro-contexto" focado em uma única responsabilidade. O que um agente produziu nunca é repassado como texto livre para outro agente — apenas como structured data serializada.

### 2.2 Fan-out Paralelo com Isolamento Total

Contribuidores e contribuições são analisados em paralelo via `Send` API do LangGraph.js. Cada worker:
- Recebe **apenas** seu próprio payload (dados de UM contribuidor ou UMA contribuição)
- Cria um `createAgent()` independente
- Não tem acesso ao estado completo do grafo
- Não compartilha contexto com outros workers
- Retorna structured output validado por Zod

Resultados são acumulados via `ReducedValue` com reducer `concat`.

### 2.3 Structured Output Obrigatório

Todo agente usa `model.withStructuredOutput(zodSchema)` injetado no `createAgent()`. O output é validado automaticamente pelo Zod antes de entrar no state do grafo. Isso garante que dados trafeguem entre estágios de forma estritamente tipada — sem parsing manual de JSON, sem alucinações de formato, sem campos faltantes.

### 2.4 Separação Determinístico vs LLM

- **Métricas quantitativas** (contagem de arquivos, linhas, complexidade, churn, frequência) são computadas por código TypeScript determinístico — sem LLM
- **Avaliações qualitativas** (qualidade do código, risco, impacto, notas de revisão) são feitas pelo LLM, que recebe os dados quantitativos como contexto adicional
- O LLM **nunca** computa números — apenas interpreta e contextualiza

### 2.5 Resiliência e Graceful Degradation

- Erro em um worker de fan-out **não interrompe** os demais workers
- Workers que falham são reportados como `errors[]` mas o pipeline continua
- Se TODOS os workers de um estágio falharem, o estágio seguinte opera com dados parciais
- Rate limiting: workers paralelos são throttled para respeitar limites da API

---

## 3. Pipeline Detalhado: Estágio por Estágio

### 3.0 Fluxo de Dados Entre Estágios

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                          FLUXO DE DADOS DO PIPELINE                           │
│                                                                              │
│  Stage 0 (código)           Stage 1 (LLM)          Stage 2 (LLM ×N)          │
│  ┌─────────────┐           ┌─────────────┐        ┌─────────────┐           │
│  │ Git clone   │           │ README      │        │ Commits user│           │
│  │ Git log     │──┐        │ Estrutura   │──┐     │ PRs user    │──┐        │
│  │ GitHub API  │  │        │ Stats tempo │  │     │ Áreas user  │  │        │
│  │ Config parse│  │        │ PRs sumário │  │     │ Proj. name  │  │        │
│  │ LINKING     │  │        │ Tags/release│  │     │              │  │        │
│  │ TRIAGE      │  │        │ Proj. name  │  │     │              │  │        │
│  │ PRÉ-METRICS │  │        └──────┬──────┘  │     └──────┬──────┘  │        │
│  └──────┬──────┘  │               │         │            │         │        │
│         │         │               ▼         │            ▼         │        │
│         │         │        ProjectProfile   │     ContributorProfile│        │
│         │         │        FeatureTimeline  │     (×N, paralelo)    │        │
│         │         │        KeyContributors  │                       │        │
│         │         │        KeyContribution  │                       │        │
│         │         │               │         │            │         │        │
│         │         │               └────┬────┘            └────┬────┘        │
│         │         │                    │                      │              │
│         │         │     Stage 3 (LLM ×M)          Stage 4 (LLM)             │
│         │         │    ┌─────────────┐            ┌─────────────┐           │
│         │         │    │ Diff commit │            │ ProjProfile  │           │
│         │         │    │ Métricas qtt│──┐         │ Top10 perfis │──┐        │
│         │         │    │ PR context  │  │         │ Top10 métrics│  │        │
│         │         │    │ Proj. name  │  │         │ Agregados    │  │        │
│         │         │    └──────┬──────┘  │         └──────┬──────┘  │        │
│         │         │           │         │                │         │        │
│         │         │           ▼         │                ▼         │        │
│         │         │    ContributionMetric│         Report (md+json) │        │
│         │         │    (×M, paralelo)    │                          │        │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

### 3.1 Stage 0: Coleta, Enriquecimento e Pré-processamento

**Tipo**: Código determinístico (sem LLM)
**Objetivo**: Coletar, linkar e enriquecer todos os dados brutos do projeto, preparando-os para consumo pelos estágios de análise.

#### 3.1.1 Git Data Collection

```
Operações:
  git clone --depth 1 --single-branch --branch <target> <url>
  git log --all --format="%H|%an|%ae|%aI|%s" --numstat
  git tag --sort=-creatordate
  git branch -a
  git ls-files
  git log --all --oneline --decorate   (para identificar merges, tags)
  git diff <sha>^ <sha>                (para cada commit significativo)
```

**Output bruto**:
- `CommitRaw[]`: sha, author, email, date (ISO 8601), message, filesChanged, insertions, deletions, fileList
- `Tag[]`: name, sha, date
- `Branch[]`: name, sha

**Tratamento especial**:
- Commits de merge são identificados e marcados (têm múltiplos parents)
- O diff completo só é extraído para commits que passarem pela triagem (Stage 3), não para todos

#### 3.1.2 GitHub Data Collection

```
Endpoints:
  GET /repos/{owner}/{repo}                         → metadata do repo
  GET /repos/{owner}/{repo}/pulls?state=all         → todos os PRs
  GET /repos/{owner}/{repo}/pulls/{n}/reviews       → reviews de cada PR
  GET /repos/{owner}/{repo}/pulls/{n}/comments      → comments de cada PR
  GET /repos/{owner}/{repo}/pulls/{n}/commits       → commits do PR
  GET /repos/{owner}/{repo}/issues?state=all        → issues
  GET /repos/{owner}/{repo}/issues/{n}/comments     → comments
  GET /repos/{owner}/{repo}/issues/{n}/timeline     → eventos (labels, milestones)
  GET /repos/{owner}/{repo}/contributors            → lista de contribuidores
  GET /repos/{owner}/{repo}/languages               → linguagens
  GET /repos/{owner}/{repo}/releases                → releases
  GET /repos/{owner}/{repo}/contents/CHANGELOG.md   → changelog se existir
  GET /repos/{owner}/{repo}/contents/README.md      → README
```

**Output bruto**:
- `PRRaw[]`: number, title, author, state, createdAt, mergedAt, labels[], commits[], reviews[], comments[]
- `IssueRaw[]`: number, title, author, state, labels[], createdAt, closedAt, comments[]
- `Release[]`: tag, name, body, createdAt
- `ContributorRaw[]`: username, contributions (count)

**Rate limiting**: `@octokit/rest` com plugin de throttling (`@octokit/plugin-throttling`), respeitando `x-ratelimit-remaining`.

#### 3.1.3 Config & Metadata Parsing

Arquivos analisados no repositório clonado:

| Arquivo(s) | O que extrai |
|-----------|-------------|
| `.github/workflows/*.yml` | CI/CD pipelines, triggers, environments |
| `.github/dependabot.yml` | Dependência automática configurada |
| `package.json` | Dependências, scripts, build system Node |
| `tsconfig.json` | Configuração TypeScript |
| `pyproject.toml` / `setup.py` / `setup.cfg` | Build system Python, dependências |
| `Cargo.toml` | Build system Rust |
| `go.mod` | Módulo Go |
| `.eslintrc*`, `.prettierrc*`, `biome.json` | Linters/formatadores |
| `.editorconfig` | Padrões de código |
| `docker-compose.yml`, `Dockerfile` | Infraestrutura |
| `Makefile`, `Taskfile.yml`, `justfile` | Scripts de build |
| `renovate.json` | Dependabot alternativo |
| `.nvmrc`, `.node-version` | Versão Node |
| `CHANGELOG.md` | Histórico de releases (parsing de seções) |

**Output**: `ConfigProfile { ci: CIInfo, buildSystem: string, linters: string[], packageManager: string, hasDocker: boolean }`.

#### 3.1.4 Data Linking (Commits ↔ PRs ↔ Issues ↔ Releases)

**Problema**: Dados de git e GitHub chegam desconectados. Para análise coerente, precisamos linká-los.

```
LINKING RULES:

1. commit ←→ PR:
   - Para cada PR, via GET /pulls/{n}/commits, obtemos lista de SHAs
   - Mapeamos SHA → PR number
   - Merge commits são identificados via padrão "Merge pull request #N"

2. PR ←→ Issue:
   - Issues e PRs compartilham numeração no GitHub
   - PRs são issues com `pull_request != null`
   - Labels e milestones de issues são linkados ao PR

3. commit ←→ Release:
   - Para cada git tag, mapeamos tag → SHA
   - Commits entre tags consecutivas pertencem àquela release

4. commit ←→ Contributor:
   - Mapeamos author email → GitHub username via commits do PR
   - Fallback: author name → username via heurística
```

**Output**: `LinkedData { commitToPR: Map<sha, prNumber>, prToIssue: Map<prNumber, issueNumber>, commitToRelease: Map<sha, releaseTag>, authorToUsername: Map<email, username> }`.

#### 3.1.5 Commit Classification & Triage

**Scoring para selecionar commits que merecem deep analysis (Stage 3)**:

```typescript
function scoreCommit(commit: CommitData): number {
  let score = 0;
  const msg = commit.message.toLowerCase();

  // Tipo do commit
  if (msg.includes("feat:") || msg.includes("breaking") || msg.includes("major"))
    score += 10;
  if (msg.includes("fix:") || msg.includes("bug") || msg.includes("security"))
    score += 8;
  if (msg.includes("refactor") || msg.includes("perf:"))
    score += 5;
  if (msg.includes("revert"))
    score += 3;

  // Depriorizar chores e docs puros
  if (/^(chore|docs|style|ci|build)(\(.+\))?:/.test(msg))
    score -= 5;

  // Magnitude da mudança
  score += Math.min(commit.filesChanged * 0.5, 5);
  score += Math.min((commit.insertions + commit.deletions) / 500, 5);

  // Arquivos sensíveis (segurança, config, infra)
  const sensitivePatterns = [
    /auth/i, /secret/i, /token/i, /password/i, /key/i,
    /\.env/, /config/, /docker/i, /k8s/i, /deploy/i, /ci/i
  ];
  if (sensitivePatterns.some(p => p.test(commit.fileList.join(" "))))
    score += 5;

  return score;
}
```

**Output**: `keyContributionShas: string[]` (top-100 commits por score, ordenados).

#### 3.1.6 Pre-Computed Metrics (para alimentar os LLMs)

Métricas agregadas computadas deterministicamente **antes** de qualquer LLM ver os dados:

```
COMPUTED METRICS:

1. Time-Series Commit Stats:
   - commitsPerMonth: { month: string, count: number, linesAdded: number, linesDeleted: number }[]
   - Usado por: Stage 1 (para inferir fases de desenvolvimento), Stage 4 (velocity trend)

2. Contributor Summary Stats:
   - commitsPerAuthor: { username: string, commits: number, linesAdded: number, linesDeleted: number, files: string[] }[]
   - Usado por: Stage 1 (para identificar key contributors), Stage 2 (como base do perfil)

3. File Churn Heatmap:
   - fileChurn: { path: string, changes: number, authors: string[], lastTouched: string }[]
   - Usado por: Stage 1 (áreas mais ativas), Stage 4 (top churn areas)

4. PR Cycle Time:
   - prStats: { number: number, hoursToMerge: number, reviewCount: number, commentCount: number }[]
   - Usado por: Stage 1 (eficiência do processo), Stage 4 (velocity analysis)

5. Release Cadence:
   - releases: { tag: string, date: string, commitsSincePrevious: number, daysSincePrevious: number }[]
   - Usado por: Stage 1 (para feature timeline)

6. Type Distribution:
   - typeDistribution: { feature: n, fix: n, refactor: n, docs: n, test: n, chore: n, perf: n, security: n, revert: n }
   - Usado por: Stage 1, Stage 4

7. Contributor File Ownership:
   - Para cada autor, quais arquivos ele mais modificou (top-10)
   - fileOwnership: { username: string, topFiles: { path: string, changes: number }[] }[]
   - Usado por: Stage 2 (expertise areas)
```

#### 3.1.7 Agent Trace Ingestion (Fonte de Dados Opcional)

**Contexto**: O requisito menciona "agentes de código" como fonte de dados. Coding agents (OpenCode, Claude Code, Copilot CLI, Aider, Cursor, etc.) produzem traces ricos em metadados sobre como o código foi escrito.

```
FONTES DE TRACES DE AGENTES:

1. OpenCode Traces:
   - Arquivos de log: ~/.local/share/opencode/sessions/*.jsonl
   - Cada linha: { timestamp, role, content?, tool_calls?, tool_results? }

2. Claude Code Traces:
   - Arquivos: ~/.claude/projects/*/ *.jsonl
   - Estrutura similar: turnos de conversa, tool calls, file edits

3. Aider Traces:
   - Arquivos: .aider.chat.history.md
   - Markdown com blocos de código e diffs aplicados

4. GitHub Copilot Chat:
   - Via GitHub API: GET /user/ copilot/chat/ sessions

EXTRAÇÃO DE METADADOS:

Para cada trace de agente:
  - tool_calls: quais ferramentas foram usadas (file_edit, bash, search, etc.)
  - files_edited: quais arquivos foram modificados pelo agente
  - errors_encountered: quais erros o agente encontrou
  - human_feedback: intervenções humanas (aprovações, correções)
  - task_description: o que o agente estava tentando fazer
  - tokens_used: custo computacional

USO NO PIPELINE:

Os traces de agentes são linkados aos commits:
  - Se o trace resultou em um commit (SHA conhecido), link direto
  - Se não, heurística: timestamp do trace ≈ timestamp do commit

Dados de trace enriquecem:
  - Stage 2 (Contributor): foi assistido por agente? Quanto? Qual agente?
  - Stage 3 (Contribution): o código foi gerado por agente? Quais tools usadas?
  - Stage 4 (Report): eficiência do uso de agentes, dependência de AI

SCHEMA DO AGENT TRACE:
  agentSessions: {
    agent: "opencode" | "claude-code" | "aider" | "copilot" | "unknown",
    sessionId: string,
    timestamp: string,
    taskDescription?: string,
    filesEdited: string[],
    toolCalls: { tool: string, count: number }[],
    errors: number,
    humanInterventions: number,
    linkedCommitSha?: string,
  }[]
```

**Output**: `agentTraces[]` (array vazio se não encontrado, pipeline funciona normalmente sem isso).

---

### 3.2 Stage 1: Project Understanding & Feature Timeline

**Tipo**: `createAgent()` único (LLM)
**Objetivo**: Produzir um modelo semântico do projeto: propósito, arquitetura, stack, fases de desenvolvimento, e uma **linha do tempo de funcionalidades** inferida dos dados.

#### Input (Contexto Montado pelo Nó)

O nó `analyzeProject` monta o seguinte contexto (~3K tokens):

```
## Repository: {repoUrl}
## Branch: {targetBranch}

### README
{readmeContent truncado em 2500 caracteres}

### Project Structure
Diretórios raiz: {rootDirs}
Total de arquivos: {fileCount}
Linguagens: {languages}

### Configuration
Build system: {configs.buildSystem}
Package manager: {configs.packageManager}
CI/CD: {configs.ci.workflows}
Linters: {configs.linters}

### Changelog (se existir)
{changelogContent truncado em 1500 caracteres}

### Release History
{releases[] mapeados para: tag, date, commitsSincePrevious}

### Time-Series Commit Activity
{commitsPerMonth[] mapeados para: month, count, linesAdded, linesDeleted}

### Contributor Overview
{top-10 autores por número de commits: username, commits, files}

### PR Statistics
Total PRs: {totalPRs}
Merged: {mergedPRs}
Avg time to merge: {avgHoursToMerge}h
PRs with reviews: {reviewedPRs}

### Commit Type Distribution
{typeDistribution}

### File Churn Top-10
{topChurnFiles: path, changes, authors}
```

**O que NÃO entra no contexto**: código fonte, diffs, conteúdo de PRs, dados individuais de issues.

#### System Prompt

```
Você é um arquiteto de software sênior realizando uma análise profunda de uma codebase.

Seu objetivo: construir um modelo semântico completo do projeto — propósito,
arquitetura, stack, fases de desenvolvimento e uma LINHA DO TEMPO DE FUNCIONALIDADES.

VOCÊ RECEBERÁ (dados pré-processados):
- README do projeto
- Estrutura de diretórios e linguagens
- Configurações (build, CI, linters)
- Histórico de releases (tags + datas)
- Atividade de commits ao longo do tempo (mensal: contagem, linhas)
- Distribuição de tipos de commit (feat, fix, refactor, etc.)
- Estatísticas de PR (total, taxa de merge, tempo médio)
- Arquivos com maior churn
- Changelog (se disponível)

INSTRUÇÕES DETALHADAS:

1. PROPÓSITO E STACK (ProjectProfile):
   a. Nome do projeto
   b. Propósito: 1 parágrafo explicando o que o projeto faz e para quem
   c. Tech stack completa: linguagens, frameworks, bancos, infra — inferida
      dos configs + estrutura de diretórios + README
   d. Padrão arquitetural: monolith, microservices, modular monolith, plugin-based, etc.
      INFIRA dos diretórios (ex: /services/* indica microservices) e configurações
   e. Fases de desenvolvimento: identifique épocas distintas na atividade de commits
      (ex: "Protótipo inicial (2023-Q1)", "Estabilização (2023-Q2-Q3)",
      "Escalabilidade (2024)") — BASEIE-SE nas time-series de commits por mês
   f. Observações notáveis sobre o projeto

2. LINHA DO TEMPO DE FUNCIONALIDADES (FeatureTimeline):
   Para cada funcionalidade significativa identificada, produza:
   a. Nome descritivo da feature
   b. Descrição: o que foi implementado
   c. Período: startDate, endDate (ISO 8601) — inferido dos picos de atividade
      nos dados time-series, releases e changelog
   d. SHAs de início e fim (use os commits das releases/tags como referência)
   e. Contribuidores envolvidos (dos dados de top authors)
   f. Impacto: high/medium/low — julgue pelo volume de linhas e arquivos
   g. Áreas do código afetadas (diretórios/módulos principais)

   COMO INFERIR FEATURES (raciocínio):
   - Picos na time-series de commits indicam início de features
   - Releases/tags marcam conclusões de features
   - Changelog (se existir) lista features por versão
   - PRs com labels "feature" ou "enhancement" são pistas
   - Commits do tipo "feat:" agrupados por proximidade temporal e diretório

3. KEY CONTRIBUTORS:
   Identifique quem são os contribuidores mais relevantes (top-5 a top-10)
   baseado em: volume de commits, diversidade de áreas tocadas, longevidade.

4. KEY CONTRIBUTIONS:
   Liste os SHAs das contribuições mais importantes para análise profunda.
   Priorize: features, fixes de segurança, refactors grandes, breaking changes.

Seja específico e baseie-se nos dados fornecidos. NÃO invente features, releases
ou datas que não tenham suporte nos dados. Se não houver dados suficientes para
inferir algo, indique "insufficient data" em vez de fabricar.
```

#### Output Schema (Zod) — `ProjectProfile`

```typescript
export const ProjectProfileSchema = z.object({
  name: z.string(),
  purpose: z.string(),
  techStack: z.array(z.string()),
  architecturePattern: z.string(),
  developmentPhases: z.array(z.object({
    name: z.string(),
    period: z.string(),       // "2023-Q1 a 2023-Q3"
    description: z.string(),
    commitRange: z.object({ start: z.number(), end: z.number() }),
  })),
  featureTimeline: z.array(z.object({
    name: z.string(),
    description: z.string(),
    startCommit: z.string(),
    endCommit: z.string(),
    startDate: z.string(),    // ISO 8601
    endDate: z.string(),
    contributors: z.array(z.string()),
    impact: z.enum(["high", "medium", "low"]),
    affectedAreas: z.array(z.string()),
    evidence: z.array(z.string()), // tags, releases, PRs que suportam esta feature
  })),
  repoStats: z.object({
    totalCommits: z.number(),
    totalContributors: z.number(),
    totalPRs: z.number(),
    firstCommitDate: z.string(),
    lastCommitDate: z.string(),
    primaryLanguage: z.string(),
  }),
  keyObservations: z.array(z.string()),
  contributorsOfInterest: z.array(z.string()),  // usernames para Stage 2
  keyContributionShas: z.array(z.string()),      // SHAs para Stage 3
});
```

**O Stage 1 também produz a lista filtrada**:
- `contributorsOfInterest`: os contribuidores que merecem perfil individual (Stage 2)
- `keyContributionShas`: os commits que merecem deep analysis (Stage 3)

Isso fecha o loop: o LLM do Stage 1 não só entende o projeto como **guia os próximos estágios**, decidindo o que merece análise profunda.

---

### 3.3 Stage 2: Contributor Profiling Through Timeline

**Tipo**: `createAgent()` × N workers (paralelo via Send)
**Objetivo**: Para cada contribuidor relevante, traçar um perfil completo que mostre sua **evolução ao longo da linha do tempo** do projeto.

#### Input por Worker

Cada worker recebe **apenas** os dados do contribuidor específico:

```
## Contributor: {username}
## Project: {projectName}

### Activity Summary
Total commits: {totalCommits}
Total PRs created: {totalPRs}
Total PR reviews: {totalReviews}
Lines added/deleted: {linesAdded} / {linesDeleted}
First contribution: {firstCommitDate}
Last contribution: {lastCommitDate}
Active months: {activeMonths} / {totalProjectMonths}

### Contribution Timeline (mensal)
{monthlyActivity[]: month, commits, linesAdded, linesDeleted, filesTouched}

### Contribution Types
{typeDistribution: feature: N, fix: N, refactor: N, docs: N, test: N, chore: N}

### Top Files Touched
{topFiles[]: path, changes, lastTouched}

### PR History (últimos 20)
{título, estado (merged/closed/open), reviews recebidas, tempo até merge}

### Review History (PRs que ele revisou)
{reviewsGiven[]: PR#, author, verdict (approved/changes_requested/commented)}

### Agent Usage (se dados de agent traces disponíveis)
Agente mais usado: {topAgent}
% de commits com assistência de agente: {agentAssistedPercent}
```

**O que NÃO entra**: commits de outros contribuidores, diffs completos, perfil de outros contribuidores.

#### System Prompt

```
Você é um analista de equipe de desenvolvimento especializado em traçar
perfis de engenheiros de software através do seu histórico de contribuições.

Seu objetivo: analisar UM colaborador específico e traçar seu perfil completo,
com ênfase na EVOLUÇÃO TEMPORAL — como seu papel, foco e qualidade mudaram
ao longo do ciclo de vida do projeto.

VOCÊ RECEBERÁ (apenas dados DESTE colaborador):
- Resumo de atividade (commits, PRs, reviews, linhas)
- Linha do tempo mensal de contribuições (commits, linhas, arquivos por mês)
- Distribuição de tipos de contribuição (feat, fix, refactor, etc.)
- Top arquivos que ele modificou
- Histórico de PRs (títulos, estados, reviews)
- Histórico de reviews que ele fez
- Se disponível: dados de uso de coding agents

INSTRUÇÕES DETALHADAS:

1. PAPEL (role):
   - core_maintainer: >30% dos meses ativo, toca áreas core, revisa outros
   - frequent_contributor: ativo consistentemente, mas não domina o projeto
   - occasional_contributor: contribuições esporádicas
   - newcomer: entrou recentemente, atividade crescente
   BASEIE-SE no percentual de meses ativos vs total do projeto e na variedade
   de áreas tocadas.

2. ÁREAS DE ESPECIALIDADE (expertiseAreas):
   Liste os diretórios/módulos que ele mais tocou. Se há concentração (>50%
   dos commits em uma área), ele é especialista naquela área. Se é distribuído,
   é generalista.

3. FOCO PRINCIPAL (primaryFocus):
   1 frase descrevendo o foco principal (ex: "Especialista em frontend React,
   com contribuições ocasionais em APIs")

4. PADRÃO DE COLABORAÇÃO (collaborationPattern):
   - solo: maioria dos PRs sem revisão ou com 1 revisão
   - pair: frequentemente revê e é revisto
   - reviewer: faz mais reviews que commits
   - lead: revisa muitos PRs de outros, toca áreas críticas, consistente

5. FASES DE ATIVIDADE (activityPhases) — O ELEMENTO TEMPORAL:
   Analise a timeline mensal e identifique FASES DISTINTAS:
   a. Período (ex: "2024-Q1 a 2024-Q2")
   b. Foco nesse período (ex: "Migração para TypeScript")
   c. Quantidade de commits
   d. Tipo primário de contribuição nessa fase

   EXEMPLO DE COMO IDENTIFICAR FASES:
   - Mudança brusca no volume de commits → nova fase
   - Mudança nos diretórios tocados → mudança de foco
   - Período sem atividade → hiato
   - Mudança no tipo de contribuição (ex: de features para fixes) → mudança de papel

6. QUALIDADE DE CÓDIGO (codeQualityScore, 0-100):
   Avalie baseado em padrões observáveis:
   - Tamanho médio dos commits (commits menores e focados = melhor)
   - Qualidade das mensagens de commit (convencionais, descritivas = melhor)
   - Tempo até merge dos PRs (merge rápido com revisão = bom sinal)
   - Reviews recebidas (muitos "changes requested" = preocupante)
   - Proporção de testes (commits que tocam arquivos de teste)
   - Consistência (padrão previsível de contribuição)

7. STRENGTHS e AREAS FOR IMPROVEMENT:
   Liste pontos fortes e áreas de melhoria específicos, baseados nos dados.

SEJA ESPECÍFICO. Baseie-se exclusivamente nos dados fornecidos.
NÃO compare com outros contribuidores.
Se houver dados de uso de agentes, mencione o impacto no perfil.
```

#### Output Schema (Zod) — `ContributorProfile`

```typescript
export const ContributorProfileSchema = z.object({
  username: z.string(),
  displayName: z.string().nullable(),
  role: z.enum(["core_maintainer", "frequent_contributor", "occasional_contributor", "newcomer"]),
  joinDate: z.string(),
  lastActiveDate: z.string(),
  totalCommits: z.number(),
  totalPRs: z.number(),
  totalReviews: z.number(),
  linesAdded: z.number(),
  linesDeleted: z.number(),

  expertiseAreas: z.array(z.string()),
  primaryFocus: z.string(),
  contributionTypes: z.record(z.number()),
  collaborationPattern: z.enum(["solo", "pair", "reviewer", "lead"]),

  // O elemento temporal — central para o requisito
  activityPhases: z.array(z.object({
    period: z.string(),
    focus: z.string(),
    commitCount: z.number(),
    primaryContributionType: z.enum(["feature", "fix", "refactor", "review", "docs"]),
  })),

  // Qualidade
  codeQualityScore: z.number().min(0).max(100),
  avgCommitSize: z.number(),             // linhas por commit
  testFileRatio: z.number(),             // % de arquivos de teste tocados
  avgPrTimeToMergeHours: z.number(),
  conventionalCommitRatio: z.number(),   // % de mensagens convencionais

  // Agentes (se dados disponíveis)
  agentAssistedPercent: z.number().default(0),
  preferredAgent: z.string().nullable().default(null),

  strengths: z.array(z.string()),
  areasForImprovement: z.array(z.string()),
});
```

---

### 3.4 Stage 3: Contribution Deep Metrics

**Tipo**: `createAgent()` × M workers (paralelo via Send) + pré-processamento determinístico
**Objetivo**: Para cada contribuição significativa (commit/PR), produzir métricas quantitativas (código) e avaliação qualitativa (LLM).

#### Fase A: Métricas Quantitativas (CÓDIGO, sem LLM)

Antes do LLM ver o diff, o sistema computa deterministicamente:

```typescript
function computeQuantitativeMetrics(commit: CommitData): QuantitativeMetrics {
  return {
    // Volume
    filesChanged: commit.filesChanged,
    linesAdded: commit.insertions,
    linesDeleted: commit.deletions,
    lineRatio: commit.insertions / (commit.insertions + commit.deletions || 1),

    // Testes
    testFilesTouched: commit.fileList.filter(isTestFile).length,
    testLinesAdded: 0,    // computado analisando o diff específico dos test files
    testLinesDeleted: 0,

    // Config/Infra
    configFilesTouched: commit.fileList.filter(isConfigFile).length,
    ciFilesTouched: commit.fileList.filter(isCIFile).length,
    binaryFilesTouched: commit.fileList.filter(isBinary).length,

    // Complexidade
    churnScore: computeChurn(commit.fileList, historicalChurnData),
    complexityDelta: estimateComplexityDelta(commit.diff),
  };
}

function isTestFile(path: string): boolean {
  return /\.(test|spec)\.(ts|tsx|js|jsx|py|go|rs)$/.test(path)
    || path.includes("__tests__/")
    || path.includes("tests/")
    || path.includes("test/");
}

function isConfigFile(path: string): boolean {
  return /\.(json|yaml|yml|toml|cfg|ini|env|rc)$/.test(path)
    && !path.includes("src/");
}

function isCIFile(path: string): boolean {
  return path.startsWith(".github/workflows/")
    || path.includes(".gitlab-ci")
    || path.includes("Jenkinsfile")
    || path.includes("Dockerfile");
}
```

#### Fase B: Avaliação Qualitativa (LLM)

O worker `metricContribution` recebe:

```
## Commit: {sha}
## Author: {author}
## Date: {date}
## Message: {message}

### Quantitative Metrics (pre-computed)
Files changed: {quantitative.filesChanged}
Lines: +{quantitative.linesAdded} / -{quantitative.linesDeleted}
Test files touched: {quantitative.testFilesTouched}
Config files touched: {quantitative.configFilesTouched}
CI files touched: {quantitative.ciFilesTouched}
Churn score: {quantitative.churnScore}

### PR Context (se linkado a um PR)
PR #{prNumber}: {title}
State: {state}  Merged at: {mergedAt}
Reviews: {reviewCount} reviews
Discussion: {commentSummaries} (primeiros 5 comentários)

### Diff (truncado se >8000 caracteres)
{diff}
```

#### System Prompt

```
Você é um revisor de código sênior. Seu objetivo: analisar EM PROFUNDIDADE
UMA única contribuição (commit/PR), avaliando qualidade, risco e impacto.

VOCÊ RECEBERÁ:
- Métricas quantitativas pré-calculadas (já computadas, use como contexto)
- O diff do commit (pode estar truncado)
- Mensagem do commit
- Contexto do PR (se aplicável: discussão, reviews)

INSTRUÇÕES — AVALIAÇÃO QUALITATIVA:

1. TIPO DA CONTRIBUIÇÃO (type):
   Classifique exatamente: feature, fix, refactor, docs, test, perf, security, chore, revert
   BASEIE-SE no diff e na mensagem, não apenas no prefixo convencional.

2. QUALIDADE DO CÓDIGO (codeQuality):
   excellent: código limpo, bem organizado, boa nomenclatura, tratamento de
     erros adequado, mudanças mínimas para o objetivo
   good: código correto, pequenos pontos de melhoria
   adequate: código funcional mas com débito técnico visível
   poor: código problemático (duplicação, complexidade desnecessária,
     falta de tratamento de erros, naming ruim)

3. QUALIDADE DOS TESTES (testingQuality):
   well_tested: novos testes adicionados, ou mudanças cobertas por testes existentes
   adequate: alguns testes, mas cobertura insuficiente
   insufficient: testes mínimos ou superficiais
   none: nenhum teste

4. RISCO (riskLevel):
   low: mudança isolada, baixo impacto, área não-crítica
   medium: mudança moderada, área de média criticidade
   high: mudança grande em área crítica, potencial de regressão
   critical: mudança em segurança, auth, dados, ou infraestrutura core

5. IMPACTO ARQUITETURAL (architecturalImpact):
   none, minor, moderate, major — avalie se a mudança altera a arquitetura

6. IMPLICAÇÕES DE SEGURANÇA (securityImplications):
   none, low, medium, high — avalie se há superfície de ataque ou dados sensíveis

7. BREAKING CHANGE:
   true/false — a mudança quebra compatibilidade?

8. NOTAS DE REVISÃO (reviewNotes, 2-3 parágrafos):
   Escreva uma revisão narrativa incluindo:
   a. O que foi feito e por quê (contexto, motivação)
   b. Pontos positivos da implementação
   c. Pontos de atenção, riscos, edge cases não cobertos
   d. Sugestões de melhoria (se aplicável)

FUNDAMENTE sua avaliação em trechos ESPECÍFICOS do diff. Seja técnico e objetivo.
```

#### Output Schema (Zod) — `ContributionMetric`

```typescript
export const ContributionMetricSchema = z.object({
  commitSha: z.string(),
  author: z.string(),
  date: z.string(),
  message: z.string(),
  prNumber: z.number().nullable(),

  // Computado por código (Fase A)
  quantitative: z.object({
    filesChanged: z.number(),
    linesAdded: z.number(),
    linesDeleted: z.number(),
    lineRatio: z.number(),
    testFilesTouched: z.number(),
    testLinesAdded: z.number(),
    testLinesDeleted: z.number(),
    configFilesTouched: z.number(),
    ciFilesTouched: z.number(),
    binaryFilesTouched: z.number(),
    churnScore: z.number(),
    complexityDelta: z.number(),
  }),

  // Avaliado pelo LLM (Fase B)
  qualitative: z.object({
    type: z.enum(["feature","fix","refactor","docs","test","perf","security","chore","revert"]),
    codeQuality: z.enum(["excellent","good","adequate","poor"]),
    testingQuality: z.enum(["well_tested","adequate","insufficient","none"]),
    riskLevel: z.enum(["low","medium","high","critical"]),
    architecturalImpact: z.enum(["none","minor","moderate","major"]),
    securityImplications: z.enum(["none","low","medium","high"]),
    breakingChange: z.boolean(),
    reviewNotes: z.string(),
  }),

  // Se o commit foi gerado com assistência de agente
  agentAssisted: z.boolean().default(false),
  agentName: z.string().nullable().default(null),
});
```

---

### 3.5 Stage 4: Cross-Referencing Synthesis

**Tipo**: `createAgent()` único (LLM)
**Objetivo**: Sintetizar TODOS os achados em um relatório coeso, fazendo **cross-referencing** entre colaboradores, features, riscos e métricas.

#### Input (Contexto Montado pelo Nó, ~4K tokens)

O nó `synthesizeReport` NÃO envia dados brutos. Ele monta um resumo estruturado:

```
## Project Summary
{synthesizedProjectSummary}  (ProjectProfile resumido, ~500 tokens)

## Feature Timeline Summary
{timelineSummary}  (lista de features com datas e impacto, ~300 tokens)

## Contributor Profiles Summary (top-10)
{contributorSummaries}  (username, role, score, 1-liner, ~100 tokens cada)

## Top Contribution Findings (top-15 por score de risco)
{contributionFindings}  (sha, type, quality, risk, 1-liner, ~100 tokens cada)

## Aggregate Metrics
Quality distribution: {qualityDistribution}
Risk distribution: {riskDistribution}
Type distribution: {typeDistribution}
Top churn areas: {topChurnAreas}
Velocity trend: {velocityTrend}
Contributors by quality: {topContributorsByQuality}

## Agent Usage Summary (se dados disponíveis)
% de commits assistidos por agente: {agentAssistedPercent}
Agentes mais usados: {topAgents}
```

**O que NÃO entra**: nenhum diff, nenhum código, nenhum perfil completo, nenhuma nota de revisão completa.

#### System Prompt

```
Você é um consultor de engenharia de software produzindo um relatório
executivo de revisão de codebase.

Seu objetivo: sintetizar TODOS os achados das análises anteriores em
um relatório coeso, acionável e bem estruturado, fazendo CROSS-REFERENCING
entre as diferentes dimensões analisadas.

VOCÊ RECEBERÁ (dados já processados e sumarizados):
- Perfil do projeto (propósito, stack, arquitetura, fases, features)
- Linha do tempo de funcionalidades
- Resumos dos top-10 perfis de contribuidores
- Top-15 achados de métricas de contribuição (ordenados por risco)
- Métricas agregadas (distribuições, tendências, outliers)
- Dados de uso de coding agents (se disponíveis)

VOCÊ NÃO RECEBERÁ: código fonte, diffs, dados brutos de commits,
perfis completos de contribuidores.

INSTRUÇÕES — SÍNTESE COM CROSS-REFERENCING:

1. SUMÁRIO EXECUTIVO (1-2 parágrafos):
   Resuma o estado geral do projeto para um stakeholder não-técnico.
   Inclua: saúde do código, maturidade do time, riscos principais.

2. FINDINGS (keyFindings) — COM CROSS-REFERENCING:
   Para cada finding, conecte as dimensões. EXEMPLOS de cross-referencing:
   - "A feature X (Q2 2024) introduziu risco alto em auth — contribuidor Y,
     que tem score de qualidade abaixo da média, foi o principal autor"
   - "O módulo /api/auth tem churn 3× acima da média, concentrado em 2
     contribuidores com padrão de colaboração 'solo' — risco de knowledge silo"
   - "Durante a fase de escalabilidade (2024-H2), a proporção de testes caiu
     de 30% para 12%, coincidindo com entrada de 3 newcomers sem onboarding"
   - "Contribuidores que usam coding agents têm PRs merged 40% mais rápido,
     mas com qualidade de teste consistentemente 'insuficiente'"

   Cada finding deve ter:
   - severity: critical/high/medium/low/info
   - category: code_quality/security/testing/architecture/collaboration/velocity/technical_debt
   - title: descritivo e acionável
   - description: 1 parágrafo com evidências cross-referenced
   - evidence: SHAs, PR numbers, usernames, file paths

3. RECOMENDAÇÕES (recommendations):
   Cada recomendação deve responder:
   - O QUE fazer (ação específica)
   - POR QUE (justificativa baseada nos findings)
   - QUAL O IMPACTO ESPERADO
   - PRIORIDADE (immediate: agir esta semana, short_term: 1-3 meses, long_term: 3-12 meses)

4. MÉTRICAS AGREGADAS:
   Inclua os dados de aggregateMetrics como base factual do relatório.

SEJA DIRETO, ESPECÍFICO E ACIONÁVEL. Cada finding deve responder
"o que está errado", "qual a evidência" e "qual a consequência".
Cada recomendação deve ser executável.
```

#### Output Schema (Zod) — `Report`

```typescript
export const ReportSchema = z.object({
  title: z.string(),
  repository: z.string(),
  generatedAt: z.string(),
  analysisDurationSeconds: z.number(),

  executiveSummary: z.string(),

  projectOverview: ProjectProfileSchema.omit({ featureTimeline: true }).extend({
    timelineSummary: z.array(z.object({
      feature: z.string(),
      period: z.string(),
      impact: z.string(),
      keyContributors: z.array(z.string()),
    })),
  }),

  aggregateMetrics: z.object({
    totalContributionsAnalyzed: z.number(),
    qualityDistribution: z.record(z.number()),
    riskDistribution: z.record(z.number()),
    typeDistribution: z.record(z.number()),
    avgFilesPerCommit: z.number(),
    avgLinesPerCommit: z.number(),
    avgTestRatio: z.number(),
    avgPrTimeToMergeHours: z.number(),
    topContributorsByQuality: z.array(z.object({ username: z.string(), score: z.number() })),
    topChurnAreas: z.array(z.object({ area: z.string(), churnScore: z.number() })),
    velocityTrend: z.array(z.object({
      period: z.string(), commitCount: z.number(), linesChanged: z.number()
    })),
    agentAssistedPercent: z.number().default(0),
  }),

  keyFindings: z.array(z.object({
    severity: z.enum(["critical", "high", "medium", "low", "info"]),
    category: z.enum([
      "code_quality", "security", "testing", "architecture",
      "collaboration", "velocity", "technical_debt"
    ]),
    title: z.string(),
    description: z.string(),
    crossReference: z.string(),   // "feature X × contributor Y × risk Z"
    evidence: z.array(z.string()),
  })),

  recommendations: z.array(z.object({
    priority: z.enum(["immediate", "short_term", "long_term"]),
    category: z.string(),
    action: z.string(),
    rationale: z.string(),
    expectedImpact: z.string(),
  })),

  contributorSummaries: z.array(z.object({
    username: z.string(),
    role: z.string(),
    score: z.number(),
    highlights: z.string(),
  })),

  riskHeatmap: z.array(z.object({
    area: z.string(),
    riskScore: z.number(),   // 0-100
    topContributors: z.array(z.string()),
    topFindings: z.array(z.string()),
  })),
});
```

---

## 4. Grafo LangGraph (State + Arquitetura)

### 4.1 Diagrama de Fluxo

*(Mantido da versão anterior — o diagrama ASCII com START → collectData → analyzeProject → [fan-out profileContributor] → dispatchContributionMetrics → [fan-out metricContribution] → synthesizeReport → END)*

### 4.2 StateSchema

```typescript
import { StateSchema, ReducedValue } from "@langchain/langgraph";
import { z } from "zod";

export const ReviewerState = new StateSchema({
  // Input
  repoUrl: z.string(),
  targetBranch: z.string().default("main"),

  // Stage 0 — Coleta
  repoPath: z.string().default(""),
  commitsRaw: z.array(CommitDataSchema).default(() => []),
  prsRaw: z.array(PRDataSchema).default(() => []),
  issuesRaw: z.array(IssueDataSchema).default(() => []),
  configs: z.record(z.unknown()).default(() => ({})),
  readmeContent: z.string().default(""),
  projectStructure: z.record(z.unknown()).default(() => ({})),
  linkedData: LinkedDataSchema.default(() => ({})),
  preComputedMetrics: PreComputedMetricsSchema.default(() => ({})),
  agentTraces: z.array(AgentTraceSchema).default(() => []),

  // Stage 1 — Entendimento
  projectProfile: z.record(z.unknown()).default(() => ({})),
  featureTimeline: z.array(z.record(z.unknown())).default(() => []),
  contributorsOfInterest: z.array(z.string()).default(() => []),
  keyContributionShas: z.array(z.string()).default(() => []),

  // Stage 2 — Perfis (fan-out, reducer concat)
  contributorProfiles: new ReducedValue(
    z.array(z.record(z.unknown())).default(() => []),
    { reducer: (curr, upd) => curr.concat(upd) }
  ),

  // Stage 3 — Métricas (fan-out, reducer concat)
  contributionMetrics: new ReducedValue(
    z.array(z.record(z.unknown())).default(() => []),
    { reducer: (curr, upd) => curr.concat(upd) }
  ),

  // Stage 4 — Relatório
  finalReportMd: z.string().default(""),
  finalReportJson: z.record(z.unknown()).default(() => ({})),

  // Controle
  currentStage: z.string().default(""),
  errors: new ReducedValue(
    z.array(z.string()).default(() => []),
    { reducer: (curr, upd) => curr.concat(upd) }
  ),
  progress: z.number().default(0),
});
```

### 4.3 Estrutura do Grafo

```typescript
import { StateGraph, Send, START, END } from "@langchain/langgraph";

export function buildReviewerGraph() {
  return new StateGraph(ReviewerState)
    .addNode("collectData", collectData, {
      retryPolicy: { maxAttempts: 2, initialInterval: 5_000 }
    })
    .addNode("analyzeProject", analyzeProject, {
      retryPolicy: { maxAttempts: 2, initialInterval: 2_000 }
    })
    .addNode("profileContributor", profileContributor, {
      retryPolicy: { maxAttempts: 1, initialInterval: 1_000 }
    })
    .addNode("dispatchContributionMetrics", dispatchContributionMetrics)
    .addNode("metricContribution", metricContribution, {
      retryPolicy: { maxAttempts: 1, initialInterval: 1_000 }
    })
    .addNode("synthesizeReport", synthesizeReport, {
      retryPolicy: { maxAttempts: 2, initialInterval: 2_000 }
    })
    .addNode("handleError", handleError)

    .addEdge(START, "collectData")
    .addConditionalEdges("collectData",
      (s) => s.errors.length > 0 ? "handleError" : "analyzeProject",
      ["analyzeProject", "handleError"]
    )
    .addConditionalEdges("analyzeProject", fanOutContributors, ["profileContributor"])
    .addEdge("profileContributor", "dispatchContributionMetrics")
    .addConditionalEdges("dispatchContributionMetrics", fanOutContributions, ["metricContribution"])
    .addEdge("metricContribution", "synthesizeReport")
    .addConditionalEdges("synthesizeReport",
      (s) => s.errors.length > 0 ? "handleError" : END,
      ["handleError", "__end__"]
    )
    .addEdge("handleError", END)
    .compile();
}
```

---

## 5. Handoff: Estratégia de Isolamento de Contexto

*(Seção mantida da versão anterior — o padrão de fábrica `createAnalysisAgent()` com `createAgent` + `model.withStructuredOutput(schema)` idêntico)*

---

## 6. API + UI + CLI

*(Seções mantidas da versão anterior — Hono, Gradio→React, Commander.js)*

---

## 7. Estrutura de Diretórios

*(Mantida da versão anterior, com adições: `collection/linker.ts`, `collection/pre-metrics.ts`, `collection/agent-traces.ts`)*

```
packages/pipeline/src/collection/
├── index.ts
├── git-client.ts
├── github-client.ts
├── config-parser.ts
├── linker.ts            # NOVO: data linking commits↔PRs↔issues↔releases
├── pre-metrics.ts       # NOVO: time-series stats, churn, ownership
├── agent-traces.ts      # NOVO: parse de traces de coding agents
└── classifier.ts        # score + triage
```

---

## 8. Dependências

*(Mantidas da versão anterior, com adições)*

```json
// @reviewer/pipeline — adições:
{
  "dependencies": {
    "@octokit/plugin-throttling": "^9.0.0",
    "glob": "^11.0.0"
  }
}
```

---

## 9. Tratamento de Erros e Resiliência

### 9.1 Estratégia por Camada

| Camada | Tipo de Erro | Estratégia |
|--------|-------------|-----------|
| **Stage 0** — Clone | Repo não encontrado, sem acesso | Erro fatal → `handleError`, pipeline aborta |
| **Stage 0** — GitHub API | Rate limit, network timeout | Retry com backoff exponencial (até 3 tentativas) |
| **Stage 0** — Config parse | Arquivo malformado | Skip do arquivo, log warning |
| **Stage 1** — LLM | Timeout, rate limit, output inválido | Retry ×2. Se falhar, pipeline aborta (estágio crítico) |
| **Stage 2** — Worker LLM | Timeout, rate limit, output inválido | Worker individual falha → erro registrado, outros continuam |
| **Stage 3** — Worker LLM | Timeout, rate limit, output inválido | Worker individual falha → erro registrado, outros continuam |
| **Stage 4** — LLM | Timeout, rate limit | Retry ×2. Se falhar, report parcial sem síntese |

### 9.2 Graceful Degradation

- Se Stage 2 falhar completamente (todos os workers): Stage 4 usa apenas dados de `preComputedMetrics` para contributor summaries
- Se Stage 3 falhar completamente: Stage 4 reporta "métricas de contribuição indisponíveis"
- Se dados de agent traces não estiverem disponíveis: campos `agentAssisted*` ficam zerados

### 9.3 Rate Limiting de Workers Paralelos

O fan-out do Stage 2 e Stage 3 pode disparar dezenas de workers simultâneos. Para evitar throttling da API OpenCode Go:

```typescript
// Limita concorrência a 5 workers simultâneos
const CONCURRENT_WORKERS = 5;

// Implementado via p-limit ou semáforo customizado
import pLimit from "p-limit";

const limit = pLimit(CONCURRENT_WORKERS);

// No nó, cada worker é envolvido:
async function profileContributor(state) {
  return limit(async () => {
    // ... lógica do worker
  });
}
```

### 9.4 Progress Tracking

Cada nó emite progresso via `getWriter()` do LangGraph.js:

```typescript
import { getWriter } from "@langchain/langgraph";

async function collectData(state) {
  const writer = getWriter();
  writer({ event: "stage", data: { stage: "collectData", progress: 0.0 } });

  await cloneRepo(...);
  writer({ event: "stage", data: { stage: "collectData", progress: 0.15, detail: "cloned" } });

  await fetchCommits(...);
  writer({ event: "stage", data: { stage: "collectData", progress: 0.40, detail: "commits fetched" } });

  // ...
  writer({ event: "stage", data: { stage: "collectData", progress: 1.0, detail: "done" } });
}
```

O SSE do Hono consome esses eventos e faz stream para o frontend.

---

## 10. Estimativa de Custo (DeepSeek V4 Flash)

| Estágio | Requisições | Tokens In (~) | Tokens Out (~) |
|---------|------------|---------------|----------------|
| Stage 1 — Projeto | 1 | 3,000 | 1,500 |
| Stage 2 — Perfis | 20 (paralelo) | 2,000 × 20 | 800 × 20 |
| Stage 3 — Métricas | 80 (paralelo) | 4,000 × 80 | 1,000 × 80 |
| Stage 4 — Síntese | 1 | 4,000 | 4,000 |
| **Total** | **~102 reqs** | | **~R$ 0,12** |

Limites do OpenCode Go com DeepSeek V4 Flash: **31,650 reqs/5h**, **79,050 reqs/semana**, **158,150 reqs/mês**.

---

## 11. Ordem de Implementação

| # | Fase | Pacote | Entregável |
|---|------|--------|-----------|
| 1 | Fundação | `core` | `config.ts`, `state.ts` (StateSchema completo), todos os Zod schemas revisados |
| 2 | Coleta — Git | `pipeline` | `git-client.ts` com clone, log, tags, diff |
| 3 | Coleta — GitHub | `pipeline` | `github-client.ts` com throttling, PRs, issues, releases, README, changelog |
| 4 | Coleta — Enriquecimento | `pipeline` | `linker.ts` (commit↔PR↔issue↔release), `pre-metrics.ts` (time-series, churn, ownership), `classifier.ts` (scoring + triage) |
| 5 | Coleta — Agentes | `pipeline` | `agent-traces.ts` (parser de traces OpenCode/Claude Code/Aider) |
| 6 | Grafo esqueleto | `pipeline` | `graph.ts` com nós vazios + edges + fan-outs compilando |
| 7 | Stage 1 | `pipeline` | `analysis/project.ts`: buildProjectContext, prompt revisado, integração |
| 8 | Stage 2 | `pipeline` | `analysis/contributor.ts`: buildContributorContext, prompt temporal, Send fan-out |
| 9 | Stage 3 — Quantitativo | `pipeline` | Funções `computeQuantitativeMetrics()`, `isTestFile()`, etc. |
| 10 | Stage 3 — Qualitativo | `pipeline` | `analysis/contribution.ts`: prompt revisado, dispatch + Send fan-out |
| 11 | Stage 4 | `pipeline` | `analysis/synthesis.ts`: buildSynthesisContext com cross-referencing, prompt revisado |
| 12 | Error handling | `pipeline` | `error.ts`, retry policies, graceful degradation |
| 13 | CLI | `cli` | Commander.js com comando `run` |
| 14 | Server + SSE | `server` | Hono com endpoints, streaming SSE, progress emitter |
| 15 | Frontend | `web` | React + Vite + Tailwind: form, progress bar, 6 abas com dados reais |
| 16 | Testes | `tests/` | Unit tests (collection, classifier, linker), integration (pipeline end-to-end com repo mockado) |
