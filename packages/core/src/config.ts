import { existsSync } from "fs";
import { dirname, resolve } from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { z } from "zod";

function loadEnvFiles(): void {
  const fromCwd = resolve(process.cwd(), ".env");
  if (existsSync(fromCwd)) dotenv.config({ path: fromCwd });

  const thisFileDir = dirname(fileURLToPath(import.meta.url));
  const monorepoRoot = resolve(thisFileDir, "../../..");
  const fromMonorepoRoot = resolve(monorepoRoot, ".env");
  if (existsSync(fromMonorepoRoot)) dotenv.config({ path: fromMonorepoRoot });
}

loadEnvFiles();

// ═══════════════════════════════════════════════════════════════════════
// Reviewer — Centralized Configuration
// ═══════════════════════════════════════════════════════════════════════
//
// Toda parametrização do pipeline está neste arquivo.
// Nenhum valor fixo está espalhado pelo código-fonte.
// Sobrescreva via variáveis de ambiente (REVIEWER_*) ou programaticamente.
// ═══════════════════════════════════════════════════════════════════════

// ── Helpers: leitura de variáveis de ambiente tipadas ──

const env = {
  str(key: string, defaultValue: string | (() => string)): string {
    const raw = process.env[key];
    if (raw !== undefined) return raw;
    return typeof defaultValue === "function" ? defaultValue() : defaultValue;
  },
  num(key: string, defaultValue: number): number {
    const raw = process.env[key];
    if (raw !== undefined) { const parsed = Number(raw); if (!Number.isNaN(parsed)) return parsed; }
    return defaultValue;
  },
  bool(key: string, defaultValue: boolean): boolean {
    const raw = process.env[key];
    if (raw !== undefined) return raw === "1" || raw.toLowerCase() === "true";
    return defaultValue;
  },
  list(key: string, defaultValue: string[]): string[] {
    const raw = process.env[key];
    if (raw !== undefined) return raw.split(",").map((s) => s.trim()).filter(Boolean);
    return defaultValue;
  },
};

export type RecursivePartial<T> = {
  [P in keyof T]?: T[P] extends object ? RecursivePartial<T[P]> : T[P];
};

// ═══════════════════════════════════════════════════════════════════════
// 1. LLM — Modelo e provedor
// ═══════════════════════════════════════════════════════════════════════

export const llmConfig = {
  /** Provedor: "opencode" ou "openai" (para qualquer endpoint OpenAI-compatible) */
  provider: env.str("REVIEWER_LLM_PROVIDER", "opencode"),

  /** ID do modelo enviado ao provedor */
  model: env.str("REVIEWER_LLM_MODEL", "deepseek-v4-flash"),

  /** URL base do endpoint */
  baseURL: env.str(
    "REVIEWER_LLM_BASE_URL",
    "https://opencode.ai/zen/go/v1"
  ),

  /** API key */
  apiKey: env.str("REVIEWER_LLM_API_KEY", ""),

  /** Temperatura: 0 = determinístico, 1 = criativo */
  temperature: env.num("REVIEWER_LLM_TEMPERATURE", 0.1),

  /** Máximo de tokens na resposta do modelo (0 = sem limite explícito) */
  maxTokens: env.num("REVIEWER_LLM_MAX_TOKENS", 0),

  /** Timeout por requisição HTTP (ms) */
  timeoutMs: env.num("REVIEWER_LLM_TIMEOUT_MS", 180_000),

  /** Se deve usar structured output (withStructuredOutput) */
  useStructuredOutput: env.bool("REVIEWER_LLM_STRUCTURED_OUTPUT", true),

  /** Nome do schema para structured output */
  structuredOutputName: env.str(
    "REVIEWER_LLM_STRUCTURED_NAME",
    "analysis_output"
  ),

  /** Metodo para structured output (jsonSchema | jsonMode | functionCalling) */
  structuredOutputMethod: env.str(
    "REVIEWER_LLM_STRUCTURED_METHOD",
    "jsonMode"
  ),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 2. LangSmith — Observabilidade
// ═══════════════════════════════════════════════════════════════════════

export const langsmithConfig = {
  /** Habilita tracing */
  enabled: env.bool("REVIEWER_LANGSMITH_ENABLED", true),

  /** API key do LangSmith */
  apiKey: env.str("REVIEWER_LANGSMITH_API_KEY", ""),

  /** Nome do projeto no LangSmith */
  project: env.str("REVIEWER_LANGSMITH_PROJECT", "reviewer"),

  /** Endpoint (cloud ou self-hosted) */
  endpoint: env.str(
    "REVIEWER_LANGSMITH_ENDPOINT",
    "https://api.smith.langchain.com"
  ),

  /** Sample rate: 0 = nada, 1 = tudo */
  sampleRate: env.num("REVIEWER_LANGSMITH_SAMPLE_RATE", 1.0),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 3. Git — Coleta de dados do repositório
// ═══════════════════════════════════════════════════════════════════════

export const gitConfig = {
  /** Diretório base para clones */
  workDir: env.str(
    "REVIEWER_GIT_WORK_DIR",
    () => `${process.env.TMPDIR ?? "/tmp"}/reviewer-repos`
  ),

  /** Profundidade do clone (1 = shallow, 0 = full history) */
  cloneDepth: env.num("REVIEWER_GIT_CLONE_DEPTH", 0),

  /** Branch padrão se não especificada */
  defaultBranch: env.str("REVIEWER_GIT_DEFAULT_BRANCH", "main"),

  /** Timeout do clone (ms) */
  cloneTimeoutMs: env.num("REVIEWER_GIT_CLONE_TIMEOUT_MS", 300_000),

  /** Máximo de commits a carregar no log (0 = sem limite) */
  maxCommits: env.num("REVIEWER_GIT_MAX_COMMITS", 0),

  /** Tamanho máximo do diff completo de um commit (chars, 0 = sem limite) */
  maxDiffChars: env.num("REVIEWER_GIT_MAX_DIFF_CHARS", 0),

  /** Remove o diretório clonado após análise */
  cleanupAfterAnalysis: env.bool(
    "REVIEWER_GIT_CLEANUP_AFTER",
    true
  ),

  /** Lista de extensões de arquivo a ignorar no log */
  ignoreExtensions: env.list("REVIEWER_GIT_IGNORE_EXTENSIONS", [
    ".lock", ".sum", ".svg", ".png", ".jpg", ".jpeg", ".gif",
    ".ico", ".woff", ".woff2", ".ttf", ".eot", ".map",
  ]),

  /** Lista de diretórios a ignorar no log */
  ignoreDirs: env.list("REVIEWER_GIT_IGNORE_DIRS", [
    "node_modules", ".git", "__pycache__", ".venv", "venv",
    "dist", "build", ".next", ".turbo", "target",
  ]),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 4. GitHub — API
// ═══════════════════════════════════════════════════════════════════════

export const githubConfig = {
  /** Token de acesso (classic ou fine-grained). Vazio = sem autenticação. */
  token: env.str("REVIEWER_GITHUB_TOKEN", ""),

  /** Itens por página nas chamadas de API */
  perPage: env.num("REVIEWER_GITHUB_PER_PAGE", 100),

  /** Máximo de PRs a buscar (0 = sem limite) */
  maxPRs: env.num("REVIEWER_GITHUB_MAX_PRS", 500),

  /** Máximo de issues a buscar (0 = sem limite) */
  maxIssues: env.num("REVIEWER_GITHUB_MAX_ISSUES", 500),

  /** Máximo de comentários/reviews por PR */
  maxReviewsPerPR: env.num("REVIEWER_GITHUB_MAX_REVIEWS_PER_PR", 50),

  /** Timeout por chamada HTTP (ms) */
  timeoutMs: env.num("REVIEWER_GITHUB_TIMEOUT_MS", 30_000),

  /** Retry em caso de rate limit (aguarda o reset) */
  retryOnRateLimit: env.bool(
    "REVIEWER_GITHUB_RETRY_ON_RATE_LIMIT",
    true
  ),

  /** Máximo de tentativas em caso de rate limit */
  maxRetries: env.num("REVIEWER_GITHUB_MAX_RETRIES", 3),

  /** Se deve buscar changelog (RELEASE_NOTES.md, CHANGELOG.md, etc) */
  fetchChangelog: env.bool("REVIEWER_GITHUB_FETCH_CHANGELOG", true),

  /** Arquivos de changelog a tentar buscar, em ordem de prioridade */
  changelogFiles: env.list("REVIEWER_GITHUB_CHANGELOG_FILES", [
    "CHANGELOG.md",
    "CHANGES.md",
    "RELEASE_NOTES.md",
    "HISTORY.md",
    "CHANGELOG",
  ]),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 5. Config — Parsing de configurações do projeto
// ═══════════════════════════════════════════════════════════════════════

export const configParserConfig = {
  /** Se deve fazer parsing de configs do repositório */
  enabled: env.bool("REVIEWER_CONFIG_ENABLED", true),

  /** Arquivos de CI a analisar */
  ciPatterns: env.list("REVIEWER_CONFIG_CI_PATTERNS", [
    ".github/workflows/*.yml",
    ".github/workflows/*.yaml",
    ".gitlab-ci.yml",
    "Jenkinsfile",
    ".circleci/config.yml",
  ]),

  /** Arquivos de build system */
  buildPatterns: env.list("REVIEWER_CONFIG_BUILD_PATTERNS", [
    "package.json",
    "pyproject.toml",
    "setup.py",
    "setup.cfg",
    "Cargo.toml",
    "go.mod",
    "Makefile",
    "Taskfile.yml",
    "justfile",
  ]),

  /** Arquivos de linter/formatter */
  lintPatterns: env.list("REVIEWER_CONFIG_LINT_PATTERNS", [
    ".eslintrc*",
    ".prettierrc*",
    "biome.json",
    ".editorconfig",
    "ruff.toml",
    "pyproject.toml",
    ".pylintrc",
  ]),

  /** Arquivos de infra */
  infraPatterns: env.list("REVIEWER_CONFIG_INFRA_PATTERNS", [
    "docker-compose.yml",
    "docker-compose.yaml",
    "Dockerfile",
    ".dockerignore",
    "k8s/**/*.yml",
  ]),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 6. Classifier — Classificação e triagem de commits
// ═══════════════════════════════════════════════════════════════════════

export const classifierConfig = {
  /** Máximo de commits selecionados para deep analysis (Stage 3, 0 = sem limite) */
  maxDeepAnalysis: env.num("REVIEWER_CLASSIFIER_MAX_DEEP_ANALYSIS", 0),

  /** Score mínimo para um commit ser elegível para deep analysis */
  minScore: env.num("REVIEWER_CLASSIFIER_MIN_SCORE", 0),

  /** Pesos para palavras-chave no scorer */
  weights: {
    feature: env.num("REVIEWER_CLASSIFIER_WEIGHT_FEATURE", 10),
    fix: env.num("REVIEWER_CLASSIFIER_WEIGHT_FIX", 8),
    security: env.num("REVIEWER_CLASSIFIER_WEIGHT_SECURITY", 10),
    refactor: env.num("REVIEWER_CLASSIFIER_WEIGHT_REFACTOR", 5),
    perf: env.num("REVIEWER_CLASSIFIER_WEIGHT_PERF", 5),
    breaking: env.num("REVIEWER_CLASSIFIER_WEIGHT_BREAKING", 10),
    revert: env.num("REVIEWER_CLASSIFIER_WEIGHT_REVERT", 3),
    chore: env.num("REVIEWER_CLASSIFIER_WEIGHT_CHORE", -5),
    docs: env.num("REVIEWER_CLASSIFIER_WEIGHT_DOCS", -5),
    style: env.num("REVIEWER_CLASSIFIER_WEIGHT_STYLE", -5),
    ci: env.num("REVIEWER_CLASSIFIER_WEIGHT_CI", -5),
    build: env.num("REVIEWER_CLASSIFIER_WEIGHT_BUILD", -5),

    /** Peso por arquivo alterado (score += min(files * weight, cap)) */
    perFileWeight: env.num("REVIEWER_CLASSIFIER_PER_FILE_WEIGHT", 0.5),
    perFileCap: env.num("REVIEWER_CLASSIFIER_PER_FILE_CAP", 5),

    /** Peso por linha alterada */
    perLineDivisor: env.num("REVIEWER_CLASSIFIER_PER_LINE_DIVISOR", 500),
    perLineCap: env.num("REVIEWER_CLASSIFIER_PER_LINE_CAP", 5),
  },

  /** Palavras-chave para cada tipo */
  keywords: {
    feature: env.list("REVIEWER_CLASSIFIER_KEYWORDS_FEATURE", [
      "feat:", "feature", "adds ", "implement", "introduce",
    ]),
    fix: env.list("REVIEWER_CLASSIFIER_KEYWORDS_FIX", [
      "fix:", "bug", "resolve", "patch", "hotfix",
    ]),
    security: env.list("REVIEWER_CLASSIFIER_KEYWORDS_SECURITY", [
      "security", "vuln", "cve", "xss", "csrf", "injection", "auth",
    ]),
    breaking: env.list("REVIEWER_CLASSIFIER_KEYWORDS_BREAKING", [
      "breaking", "major", "!:", "BC:",
    ]),
    refactor: env.list("REVIEWER_CLASSIFIER_KEYWORDS_REFACTOR", [
      "refactor", "cleanup", "restructure",
    ]),
    perf: env.list("REVIEWER_CLASSIFIER_KEYWORDS_PERF", [
      "perf:", "performance", "optimize", "speed", "memory",
    ]),
  },

  /** Prefixos convencionais considerados chores/docs/style/ci/build */
  skipPrefixes: env.list("REVIEWER_CLASSIFIER_SKIP_PREFIXES", [
    "chore", "docs", "style", "ci", "build", "test",
  ]),

  /** Arquivos sensíveis (adicionam score extra) */
  sensitivePatterns: env.list("REVIEWER_CLASSIFIER_SENSITIVE_PATTERNS", [
    "auth", "secret", "token", "password", "credential",
    "key", ".env", "config", "docker", "k8s", "deploy",
    "ci", "security", "permission",
  ]),
  sensitiveWeight: env.num("REVIEWER_CLASSIFIER_SENSITIVE_WEIGHT", 5),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 7. Diff — Truncagem e processamento
// ═══════════════════════════════════════════════════════════════════════

export const diffConfig = {
  /** Tamanho máximo do diff enviado ao LLM (chars, 0 = sem limite) */
  maxCharsForLLM: env.num("REVIEWER_DIFF_MAX_CHARS_FOR_LLM", 0),

  /** Caracteres por arquivo no diff truncado */
  charsPerFile: env.num("REVIEWER_DIFF_CHARS_PER_FILE", 0),
  // 0 = distribui igualmente entre todos os arquivos

  /** Delimitador de arquivo no diff unificado */
  fileDelimiter: env.str("REVIEWER_DIFF_FILE_DELIMITER", "diff --git "),

  /** Contexto de linhas no diff (-U flag do git) */
  contextLines: env.num("REVIEWER_DIFF_CONTEXT_LINES", 3),

  /** Remove hunks binários do diff antes de enviar ao LLM */
  stripBinaryHunks: env.bool("REVIEWER_DIFF_STRIP_BINARY", true),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 8. File Classifiers — Como identificar tipos de arquivo
// ═══════════════════════════════════════════════════════════════════════

export const fileClassifiersConfig = {
  /** Regex para identificar arquivos de teste */
  testPatterns: env.list("REVIEWER_FILE_TEST_PATTERNS", [
    "\\.(test|spec)\\.[jt]sx?$",
    "\\.test\\.[jt]sx?$",
    "\\.spec\\.[jt]sx?$",
    "__tests__/",
    "/tests/",
    "/test/",
    "\\.(test|spec)\\.py$",
    "\\.(test|spec)\\.go$",
    "\\.(test|spec)\\.rs$",
    "_test\\.py$",
  ]),

  /** Regex para identificar arquivos de configuração */
  configPatterns: env.list("REVIEWER_FILE_CONFIG_PATTERNS", [
    "\\.(json|yaml|yml|toml|cfg|ini|env|rc)$",
    "docker-compose",
    "Dockerfile",
    "Makefile",
    "Taskfile",
  ]),

  /** Regex para identificar arquivos de CI */
  ciPatterns: env.list("REVIEWER_FILE_CI_PATTERNS", [
    "^\\.github/workflows/",
    "\\.gitlab-ci",
    "Jenkinsfile",
    "^\\.circleci/",
  ]),

  /** Extensões de arquivos binários */
  binaryExtensions: env.list("REVIEWER_FILE_BINARY_EXTENSIONS", [
    ".png", ".jpg", ".jpeg", ".gif", ".ico", ".svg",
    ".woff", ".woff2", ".ttf", ".eot",
    ".pdf", ".doc", ".docx", ".xls", ".xlsx",
    ".zip", ".tar", ".gz", ".bz2", ".7z",
    ".mp3", ".mp4", ".avi", ".mov",
    ".lock", ".sum",
  ]),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 9. Agent Traces — Parsing de traces de coding agents
// ═══════════════════════════════════════════════════════════════════════

export const agentTracesConfig = {
  /** Habilita busca por traces de coding agents */
  enabled: env.bool("REVIEWER_AGENT_TRACES_ENABLED", false),

  /** Caminhos onde buscar traces */
  searchPaths: {
    opencode: env.str(
      "REVIEWER_AGENT_OPENCODE_PATH",
      () => `${process.env.HOME}/.local/share/opencode/sessions/`
    ),
    claudeCode: env.str(
      "REVIEWER_AGENT_CLAUDE_PATH",
      () => `${process.env.HOME}/.claude/projects/`
    ),
    aider: env.str(
      "REVIEWER_AGENT_AIDER_PATH",
      () => `${process.env.HOME}/.aider/`
    ),
    copilot: env.str(
      "REVIEWER_AGENT_COPILOT_PATH",
      ""
    ),
  },

  /** Agentes a escanear */
  agents: env.list("REVIEWER_AGENT_AGENTS", [
    "opencode", "claude-code", "aider",
  ] as const),

  /** Máximo de sessões a carregar por agente (0 = sem limite) */
  maxSessions: env.num("REVIEWER_AGENT_MAX_SESSIONS", 0),

  /** Time window para vincular trace a commit (ms) */
  traceToCommitWindowMs: env.num(
    "REVIEWER_AGENT_TRACE_WINDOW_MS",
    600_000 // 10 minutos
  ),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 10. Pipeline — Parâmetros de cada estágio
// ═══════════════════════════════════════════════════════════════════════

export const pipelineConfig = {
  /** Estágios habilitados. Permite pular estágios para debug. */
  stages: {
    collect: env.bool("REVIEWER_STAGE_COLLECT", true),
    analyzeProject: env.bool("REVIEWER_STAGE_PROJECT", true),
    profileContributors: env.bool("REVIEWER_STAGE_CONTRIBUTORS", true),
    metricContributions: env.bool("REVIEWER_STAGE_METRICS", true),
    synthesizeReport: env.bool("REVIEWER_STAGE_SYNTHESIS", true),
  },

  /** Ordem de execução dos estágios (pode ser alterada para debug) */
  stageOrder: env.list("REVIEWER_STAGE_ORDER", [
    "collect", "analyzeProject", "profileContributors",
    "metricContributions", "synthesizeReport",
  ]),

  // ── Estágio 1: Project Understanding ──

  stage1: {
    /** Máximo de caracteres do README enviados ao LLM (0 = sem limite) */
    maxReadmeChars: env.num("REVIEWER_S1_MAX_README_CHARS", 0),

    /** Máximo de caracteres do changelog */
    maxChangelogChars: env.num("REVIEWER_S1_MAX_CHANGELOG_CHARS", 1500),

    /** Máximo de features na timeline (0 = sem limite) */
    maxFeaturesInTimeline: env.num(
      "REVIEWER_S1_MAX_FEATURES",
      0
    ),

    /** Máximo de contribuidores de interesse (0 = sem limite) */
    maxContributorsOfInterest: env.num(
      "REVIEWER_S1_MAX_CONTRIBUTORS",
      0
    ),

    /** Número de SHAs para deep analysis (0 = sem limite) */
    maxKeyContributions: env.num(
      "REVIEWER_S1_MAX_KEY_CONTRIBS",
      0
    ),

    /** Máximo de perfis de colaboradores incluídos no contexto histórico */
    maxProjectHistoryProfiles: env.num(
      "REVIEWER_S1_MAX_HISTORY_PROFILES",
      8
    ),

    /** Máximo de churn files incluídos no contexto histórico */
    maxProjectHistoryChurnFiles: env.num(
      "REVIEWER_S1_MAX_HISTORY_CHURN_FILES",
      10
    ),

    /** Máximo de key contributions incluídas no contexto histórico */
    maxProjectHistoryKeyContributions: env.num(
      "REVIEWER_S1_MAX_HISTORY_KEY_CONTRIBS",
      8
    ),

    /** Tamanho máximo do contexto de histórico do projeto (chars, 0 = sem limite) */
    maxProjectHistoryContextChars: env.num(
      "REVIEWER_S1_MAX_HISTORY_CONTEXT_CHARS",
      20_000
    ),
  },

  // ── Estágio 2: Contributor Profiling ──

  stage2: {
    /** Máximo de contribuidores a perfilar (0 = sem limite) */
    maxProfiles: env.num("REVIEWER_S2_MAX_PROFILES", 0),

    /** Máximo de PRs no contexto do worker (0 = sem limite) */
    maxPRsInContext: env.num("REVIEWER_S2_MAX_PRS_IN_CTX", 0),

    /** Máximo de fases de atividade por perfil (0 = sem limite) */
    maxActivityPhases: env.num("REVIEWER_S2_MAX_PHASES", 0),

    /** Score mínimo para ser considerado "contributor of interest" */
    minContributionScore: env.num(
      "REVIEWER_S2_MIN_SCORE",
      0
    ),
  },

  // ── Estágio 3: Contribution Metrics ──

  stage3: {
    /** Máximo de contribuições para deep analysis (0 = sem limite) */
    maxMetrics: env.num("REVIEWER_S3_MAX_METRICS", 0),

    /** Tamanho mínimo do diff para considerar o commit (evita commits vazios) */
    minDiffChars: env.num("REVIEWER_S3_MIN_DIFF_CHARS", 10),
  },

  // ── Estágio 4: Synthesis ──

  stage4: {
    /** Máximo de findings no relatório (0 = sem limite) */
    maxFindings: env.num("REVIEWER_S4_MAX_FINDINGS", 0),

    /** Máximo de recomendações (0 = sem limite) */
    maxRecommendations: env.num("REVIEWER_S4_MAX_RECOMMENDATIONS", 0),

    /** Máximo de top contributors no sumário (0 = sem limite) */
    maxContributorSummaries: env.num(
      "REVIEWER_S4_MAX_CONTRIB_SUMMARIES",
      0
    ),

    /** Máximo de top contributions nos findings (0 = sem limite) */
    maxTopContributions: env.num(
      "REVIEWER_S4_MAX_TOP_CONTRIBS",
      0
    ),

    /** Tamanho máximo do contexto de síntese (chars, 0 = sem limite) */
    maxContextChars: env.num("REVIEWER_S4_MAX_CONTEXT_CHARS", 20_000),
  },
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 11. Paralelismo — Controle de workers paralelos
// ═══════════════════════════════════════════════════════════════════════

export const concurrencyConfig = {
  /** Máximo de workers LLM simultâneos (evita throttling) */
  maxWorkers: env.num("REVIEWER_CONCURRENCY_MAX_WORKERS", 5),

  /** Timeout por worker (ms) */
  workerTimeoutMs: env.num("REVIEWER_CONCURRENCY_WORKER_TIMEOUT_MS", 180_000),

  /** Delay entre dispatches de workers (ms) para suavizar carga */
  dispatchDelayMs: env.num("REVIEWER_CONCURRENCY_DISPATCH_DELAY_MS", 100),

  /** Se deve usar p-limit para controle de concorrência */
  useSemaphore: env.bool("REVIEWER_CONCURRENCY_SEMAPHORE", true),

  /** Paralelismo interno dentro de cada batch de metricContribution.
   *  Aumentar acelera a análise de commits mas eleva o uso de tokens simultâneos.
   *  Valor seguro: 3 (15 chamadas simultâneas com maxWorkers=5). */
  batchItemConcurrency: env.num("REVIEWER_CONCURRENCY_BATCH_ITEM_CONCURRENCY", 3),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 12. Retry & Resiliência — Políticas por nó
// ═══════════════════════════════════════════════════════════════════════

export const retryConfig = {
  /** Política de retry global */
  global: {
    maxAttempts: env.num("REVIEWER_RETRY_MAX_ATTEMPTS", 2),
    initialIntervalMs: env.num("REVIEWER_RETRY_INITIAL_MS", 2000),
    backoffMultiplier: env.num("REVIEWER_RETRY_BACKOFF", 2),
    maxIntervalMs: env.num("REVIEWER_RETRY_MAX_MS", 30_000),
  },

  /** Por nó do grafo (sobrescreve global) */
  nodes: {
    collectData: {
      maxAttempts: env.num("REVIEWER_RETRY_COLLECT_MAX", 2),
      initialIntervalMs: env.num("REVIEWER_RETRY_COLLECT_INITIAL_MS", 5000),
    },
    analyzeProject: {
      maxAttempts: env.num("REVIEWER_RETRY_PROJECT_MAX", 2),
      initialIntervalMs: env.num("REVIEWER_RETRY_PROJECT_INITIAL_MS", 2000),
    },
    profileContributor: {
      maxAttempts: env.num("REVIEWER_RETRY_CONTRIB_MAX", 3),
      initialIntervalMs: env.num("REVIEWER_RETRY_CONTRIB_INITIAL_MS", 1000),
    },
    metricContribution: {
      maxAttempts: env.num("REVIEWER_RETRY_METRIC_MAX", 3),
      initialIntervalMs: env.num("REVIEWER_RETRY_METRIC_INITIAL_MS", 1000),
    },
    synthesizeReport: {
      maxAttempts: env.num("REVIEWER_RETRY_SYNTH_MAX", 2),
      initialIntervalMs: env.num("REVIEWER_RETRY_SYNTH_INITIAL_MS", 2000),
    },
  },
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 13. Graceful Degradation — Comportamento sob falha parcial
// ═══════════════════════════════════════════════════════════════════════

export const degradationConfig = {
  /** Se deve abortar o pipeline quando o Stage 1 falha */
  abortOnStage1Failure: env.bool(
    "REVIEWER_DEGRADE_ABORT_S1",
    true
  ),

  /** Se deve continuar mesmo se Stage 2 falhar totalmente */
  continueOnStage2TotalFailure: env.bool(
    "REVIEWER_DEGRADE_CONTINUE_S2",
    true
  ),

  /** Se deve continuar mesmo se Stage 3 falhar totalmente */
  continueOnStage3TotalFailure: env.bool(
    "REVIEWER_DEGRADE_CONTINUE_S3",
    true
  ),

  /** Máximo de workers com falha antes de considerar o estágio como falho */
  maxFailedWorkersRatio: env.num(
    "REVIEWER_DEGRADE_MAX_FAILED_RATIO",
    0.5
  ),

  /** Mensagem padrão quando dados estão indisponíveis por falha */
  unavailableMessage: env.str(
    "REVIEWER_DEGRADE_UNAVAILABLE_MSG",
    "Data unavailable due to analysis failure"
  ),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 14. System Prompts — Templates
// ═══════════════════════════════════════════════════════════════════════

export const promptsConfig = {
  /** Se deve carregar prompts de arquivos externos (.txt) */
  loadFromFiles: env.bool("REVIEWER_PROMPTS_FROM_FILES", false),

  /** Diretório de arquivos de prompt (relativo ao pacote pipeline) */
  promptsDir: env.str("REVIEWER_PROMPTS_DIR", "./src/prompts/"),

  /** Override inline dos system prompts (vazio = usa built-in) */
  overrides: {
    projectUnderstanding: env.str(
      "REVIEWER_PROMPT_PROJECT",
      ""
    ),
    contributorProfiling: env.str(
      "REVIEWER_PROMPT_CONTRIBUTOR",
      ""
    ),
    contributionAnalysis: env.str(
      "REVIEWER_PROMPT_CONTRIBUTION",
      ""
    ),
    reportSynthesis: env.str(
      "REVIEWER_PROMPT_SYNTHESIS",
      ""
    ),
  },

  /** Idioma dos prompts ("en", "pt", "es", etc.) */
  language: env.str("REVIEWER_PROMPTS_LANGUAGE", "pt"),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 15. Output — Formato e destino do relatório
// ═══════════════════════════════════════════════════════════════════════

export const outputConfig = {
  /** Diretório de saída padrão */
  outputDir: env.str(
    "REVIEWER_OUTPUT_DIR",
    "./reviewer-output"
  ),

  /** Formatos de saída: "md", "json", "both" */
  format: env.str("REVIEWER_OUTPUT_FORMAT", "both"),

  /** Nome do arquivo markdown (template: {repo} e {date} são substituídos) */
  markdownFileName: env.str(
    "REVIEWER_OUTPUT_MD_FILENAME",
    "{repo}-review-{date}.md"
  ),

  /** Nome do arquivo JSON */
  jsonFileName: env.str(
    "REVIEWER_OUTPUT_JSON_FILENAME",
    "{repo}-review-{date}.json"
  ),

  /** Se deve incluir os dados brutos no JSON de saída */
  includeRawData: env.bool(
    "REVIEWER_OUTPUT_INCLUDE_RAW",
    false
  ),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 16. Links — Cross-referencing weights
// ═══════════════════════════════════════════════════════════════════════

export const crossReferenceConfig = {
  /** Peso para correlação feature × contributor */
  featureContributorWeight: env.num(
    "REVIEWER_XREF_FEATURE_CONTRIB_WEIGHT",
    1.0
  ),

  /** Peso para correlação contributor × risk */
  contributorRiskWeight: env.num(
    "REVIEWER_XREF_CONTRIB_RISK_WEIGHT",
    1.0
  ),

  /** Peso para correlação area × churn */
  areaChurnWeight: env.num(
    "REVIEWER_XREF_AREA_CHURN_WEIGHT",
    1.0
  ),

  /** Número de áreas no risk heatmap (0 = sem limite) */
  riskHeatmapSize: env.num(
    "REVIEWER_XREF_RISK_HEATMAP_SIZE",
    0
  ),

  /** Threshold de score de risco para o heatmap (0-100) */
  riskHeatmapThreshold: env.num(
    "REVIEWER_XREF_RISK_HEATMAP_THRESHOLD",
    30
  ),

  /** Se deve gerar heatmap de risco no relatório */
  generateRiskHeatmap: env.bool(
    "REVIEWER_XREF_RISK_HEATMAP_ENABLED",
    true
  ),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 17. Pre-computed Metrics — Métricas agregadas
// ═══════════════════════════════════════════════════════════════════════

export const preMetricsConfig = {
  /** Se deve computar métricas agregadas antes dos LLMs */
  enabled: env.bool("REVIEWER_PREMETRICS_ENABLED", true),

  /** Quantos top arquivos no churn heatmap (0 = sem limite) */
  churnTopFiles: env.num("REVIEWER_PREMETRICS_CHURN_TOP", 0),

  /** Quantos top autores nas estatísticas (0 = sem limite) */
  topAuthors: env.num("REVIEWER_PREMETRICS_TOP_AUTHORS", 0),

  /** Quantos top arquivos por autor (ownership, 0 = sem limite) */
  ownershipTopFiles: env.num("REVIEWER_PREMETRICS_OWNERSHIP_TOP", 0),

  /** Granularidade da time-series ("month", "week", "day") */
  timeSeriesGranularity: env.str(
    "REVIEWER_PREMETRICS_GRANULARITY",
    "month"
  ),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 18. API Server
// ═══════════════════════════════════════════════════════════════════════

export const serverConfig = {
  /** Porta do servidor HTTP */
  port: env.num("REVIEWER_SERVER_PORT", 3000),

  /** Host */
  host: env.str("REVIEWER_SERVER_HOST", "0.0.0.0"),

  /** CORS: origens permitidas */
  corsOrigins: env.list("REVIEWER_SERVER_CORS_ORIGINS", [
    "http://localhost:5173", // Vite dev server
    "http://localhost:3000",
  ]),

  /** Tamanho máximo do body de requisição (bytes) */
  maxBodySize: env.num("REVIEWER_SERVER_MAX_BODY", 1024 * 1024),

  /** Máximo de reviews armazenadas em memória */
  maxStoredReviews: env.num(
    "REVIEWER_SERVER_MAX_STORED_REVIEWS",
    50
  ),

  /** TTL de uma review em memória (ms) */
  reviewTTLMs: env.num(
    "REVIEWER_SERVER_REVIEW_TTL_MS",
    3_600_000 // 1 hora
  ),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 19. CLI
// ═══════════════════════════════════════════════════════════════════════

export const cliConfig = {
  /** Nome do binário */
  binaryName: env.str("REVIEWER_CLI_NAME", "reviewer"),

  /** Se deve colorir output */
  color: env.bool("REVIEWER_CLI_COLOR", true),

  /** Se deve mostrar progresso no terminal */
  progressBar: env.bool("REVIEWER_CLI_PROGRESS_BAR", true),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 20. Logging
// ═══════════════════════════════════════════════════════════════════════

export const loggingConfig = {
  /** Nível de log: "silent", "error", "warn", "info", "debug", "trace" */
  level: env.str("REVIEWER_LOG_LEVEL", "info"),

  /** Se deve incluir timestamps */
  timestamps: env.bool("REVIEWER_LOG_TIMESTAMPS", true),

  /** Formato: "json", "pretty", "text" */
  format: env.str("REVIEWER_LOG_FORMAT", "pretty"),

  /** Arquivo de log (vazio = stdout) */
  file: env.str("REVIEWER_LOG_FILE", ""),
} as const;

// ═══════════════════════════════════════════════════════════════════════
// 21. Configuração composta — objeto raiz
// ═══════════════════════════════════════════════════════════════════════

export const config = {
  llm: llmConfig,
  langsmith: langsmithConfig,
  git: gitConfig,
  github: githubConfig,
  configParser: configParserConfig,
  classifier: classifierConfig,
  diff: diffConfig,
  fileClassifiers: fileClassifiersConfig,
  agentTraces: agentTracesConfig,
  pipeline: pipelineConfig,
  concurrency: concurrencyConfig,
  retry: retryConfig,
  degradation: degradationConfig,
  prompts: promptsConfig,
  output: outputConfig,
  crossReference: crossReferenceConfig,
  preMetrics: preMetricsConfig,
  server: serverConfig,
  cli: cliConfig,
  logging: loggingConfig,
} as const;

export type ReviewerConfig = typeof config;
export type PartialConfig = RecursivePartial<ReviewerConfig>;

// ═══════════════════════════════════════════════════════════════════════
// Merge: permite override parcial de qualquer seção da config
// ═══════════════════════════════════════════════════════════════════════

export function mergeConfig(overrides: PartialConfig): ReviewerConfig {
  return deepMerge(config as Record<string, unknown>, overrides as Record<string, unknown>) as ReviewerConfig;
}

function deepMerge(base: Record<string, unknown>, override: Record<string, unknown>): Record<string, unknown> {
  const result = { ...base };
  for (const [key, value] of Object.entries(override)) {
    if (isPlainObject(value) && isPlainObject(result[key])) {
      result[key] = deepMerge(result[key] as Record<string, unknown>, value as Record<string, unknown>);
    } else {
      result[key] = value;
    }
  }
  return result;
}

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

// ═══════════════════════════════════════════════════════════════════════
// Zod schema da config (validação estrutural)
// ═══════════════════════════════════════════════════════════════════════

export const configSchema = z.object({
  llm: z.object({
    provider: z.string(),
    model: z.string().min(1),
    baseURL: z.string().url(),
    apiKey: z.string(),
    temperature: z.number().min(0).max(2),
    maxTokens: z.number().int().min(0),
    timeoutMs: z.number().int().positive(),
    useStructuredOutput: z.boolean(),
    structuredOutputName: z.string(),
    structuredOutputMethod: z.string(),
  }),
  git: z.object({
    workDir: z.string(),
    cloneDepth: z.number().int().min(0),
    defaultBranch: z.string().min(1),
    cloneTimeoutMs: z.number().int().positive(),
    maxCommits: z.number().int().min(0),
    maxDiffChars: z.number().int().min(0),
    cleanupAfterAnalysis: z.boolean(),
  }),
  classifier: z.object({
    maxDeepAnalysis: z.number().int().min(0),
    minScore: z.number(),
  }),
  pipeline: z.object({
    stages: z.object({
      collect: z.boolean(),
      analyzeProject: z.boolean(),
      profileContributors: z.boolean(),
      metricContributions: z.boolean(),
      synthesizeReport: z.boolean(),
    }),
    stage1: z.object({
      maxReadmeChars: z.number().int().min(0),
      maxFeaturesInTimeline: z.number().int().min(0),
      maxContributorsOfInterest: z.number().int().min(0),
      maxKeyContributions: z.number().int().min(0),
      maxProjectHistoryProfiles: z.number().int().min(0),
      maxProjectHistoryChurnFiles: z.number().int().min(0),
      maxProjectHistoryKeyContributions: z.number().int().min(0),
      maxProjectHistoryContextChars: z.number().int().min(0),
    }),
    stage2: z.object({
      maxProfiles: z.number().int().min(0),
      maxPRsInContext: z.number().int().min(0),
      maxActivityPhases: z.number().int().min(0),
    }),
    stage3: z.object({
      maxMetrics: z.number().int().min(0),
      minDiffChars: z.number().int().min(0),
    }),
    stage4: z.object({
      maxFindings: z.number().int().min(0),
      maxRecommendations: z.number().int().min(0),
      maxContextChars: z.number().int().min(0),
    }),
  }),
  concurrency: z.object({
    maxWorkers: z.number().int().min(1).max(50),
    workerTimeoutMs: z.number().int().positive(),
  }),
  retry: z.object({
    global: z.object({
      maxAttempts: z.number().int().min(0).max(10),
      initialIntervalMs: z.number().int().min(100),
      backoffMultiplier: z.number().min(1),
      maxIntervalMs: z.number().int().positive(),
    }),
  }),
});

export default config;
