# Post-Review Fixes — Plano de Implementação

**Issue**: `post-review-fixes`
**Data**: 2026-07-21
**Origem**: [docs/REVIEW-2026-07-21.md](../../docs/REVIEW-2026-07-21.md)
**Scorecard atual**: 🟡 62/100

---

## Contexto e Motivação

A revisão completa do projeto Reviewer (2026-07-21) identificou gaps significativos entre a definição de produto (`docs/ARCHITECTURE.md`) e o código entregue. O pipeline principal (Stages 0-4) funciona e entrega valor — 11 projetos já foram revisados com sucesso. Porém, há débito técnico acumulado em 3 áreas críticas:

1. **Infraestrutura de engenharia**: build quebrado (TS6310), sem CI/CD, sem throttling na API do GitHub
2. **Feature diferenciadora ausente**: módulo de Agent Traces (análise de como coding agents foram usados)
3. **Cobertura de testes**: 4 dos 5 pacotes sem testes, nós críticos do pipeline sem cobertura

## Objetivo Principal

Elevar o scorecard do projeto de 🟡 62/100 para 🟢 ≥ 85/100, corrigindo os gaps críticos e implementando as features pendentes da definição de produto.

## In Scope

- Correção do build TypeScript (TS6310)
- CI/CD pipeline (GitHub Actions)
- Rate limiting na API do GitHub (`@octokit/plugin-throttling`)
- Módulo de Agent Traces (OpenCode parser inicial)
- Pré-métricas pendentes (PR Cycle Time, Release Cadence, File Ownership)
- Testes para nós core do pipeline (contributor, project-history, dispatch, scorecard)
- Teste E2E de integração
- Dockerização (Dockerfile + docker-compose)
- Atualização do ARCHITECTURE.md
- Testes de frontend e servidor
- Documentação de API (OpenAPI)
- CHANGELOG.md

## Out of Scope

- Novas features além das definidas na ARCHITECTURE.md
- Migração de stack (manter Node.js 22+, TypeScript 5.7+, LangGraph.js)
- Redesign do pipeline (manter 5 estágios atuais)
- Otimização de performance (não identificada como problema)
- npm audit / security de dependências (não analisado na revisão)

## Requisitos Funcionais

- `npm run typecheck` deve passar sem erros
- CI deve rodar em cada push/PR: install → typecheck → test
- API do GitHub deve respeitar rate limits automaticamente
- Agent traces do OpenCode devem ser parseados e linkados a commits
- PR Cycle Time, Release Cadence e File Ownership devem aparecer nas pré-métricas
- Todos os nós do pipeline devem ter cobertura de testes ≥ 80%
- Projeto deve rodar em container Docker
- ARCHITECTURE.md deve refletir o código atual
- Servidor e frontend devem ter testes
- Rotas da API devem ser documentadas

## Requisitos Técnicos

- Manter `composite: true` nos tsconfigs (build incremental)
- CI: GitHub Actions, Node 22, npm ci, tsc -b, vitest run
- Agent traces: implementar como módulo opcional (não quebra pipeline se ausente)
- Pré-métricas: computação determinística (sem LLM), alimenta estágios 1 e 4
- Testes: Vitest, mocks para LLM (respostas fixas), sem chamadas reais de API
- Docker: multi-stage build, Node 22-slim, expor porta 3000
- OpenAPI: swagger-jsdoc ou similar para rotas Hono

## Acceptance Criteria

- [ ] `npm run typecheck` passa limpo (0 erros)
- [ ] CI pipeline roda automaticamente em push/PR
- [ ] Repositórios com >100 PRs não quebram por rate limit
- [ ] `collection/agent-traces.ts` existe e tem testes
- [ ] `prStats`, `releaseCadence`, `fileOwnership` aparecem em `preComputedMetrics`
- [ ] Cobertura de testes ≥ 80% em `packages/pipeline/src/analysis/`
- [ ] `docker compose up` sobe o servidor e o frontend
- [ ] ARCHITECTURE.md menciona `analyzeProjectHistory` e schemas novos
- [ ] `npm test` passa em todos os pacotes
- [ ] `/api/docs` serve documentação OpenAPI

## Estratégia Geral de Execução

Plano dividido em 3 fases, seguindo a priorização da revisão:

### Fase 1 — Imediata (Step 001)
Infraestrutura bloqueante. Deve ser concluída primeiro.

### Fase 2 — Curto Prazo (Steps 002-004)
Features e testes. Steps 002 e 003 podem rodar em paralelo. Step 004 depende de 002 e 003.

### Fase 3 — Longo Prazo (Step 005)
Polimento e documentação. Tarefas independentes entre si.

## Ordem dos Steps

```
001_fix-build-and-ci ──┬── 002_implement-agent-traces ──┬── 004_add-core-tests
                       ├── 003_complete-pre-metrics ────┘        │
                       │                                         │
                       └── 005_docker-and-docs ──────────────────┘
```

## Regras de Paralelização

- **Steps 002 e 003**: podem rodar em paralelo (tocam arquivos diferentes)
- **Step 004**: depende de 002 e 003 completos (testes cobrem código novo)
- **Step 005**: pode rodar em paralelo com 004 (áreas independentes)
- Dentro de cada step, tasks marcadas como paralelizáveis podem rodar simultaneamente

## Regras de Coordenação

- Cada task deve ser executada por um agente implementer
- Antes de iniciar qualquer task, atualizar ROADMAP.md
- Após concluir, rodar `npm run typecheck && npm test` e reportar resultado
- Commits seguem Conventional Commits: `fix:`, `feat:`, `improve:`, `harness:`, `docs:`
- Branch: `improve/post-review-fixes` para todas as mudanças

## Estratégia de Validação

- **Build**: `npm run typecheck` (0 erros)
- **Testes**: `npm test` (todos passam)
- **CI**: push para branch dispara workflow
- **Agent traces**: teste unitário com fixture de sessão OpenCode real
- **Pré-métricas**: teste unitário com dados mock de PRs e releases
- **Docker**: `docker compose up` + curl health check
- **OpenAPI**: acessar `/api/docs` e verificar JSON schema

## Riscos Conhecidos

| Risco | Probabilidade | Impacto | Mitigação |
|-------|--------------|---------|-----------|
| TSConfig fix quebra build de produção | Média | Alto | Testar `tsc -b` (build real, não só typecheck) antes de commitar |
| Agent traces depende de formato de arquivo do OpenCode que pode mudar | Alta | Médio | Parser defensivo com try/catch; feature é opcional |
| `@octokit/plugin-throttling` pode ter breaking changes na versão atual | Baixa | Médio | Pin de versão específica no package.json |
| Testes E2E podem ser lentos (clone de repo real) | Média | Baixo | Usar repo de controle com 10 commits; cache do clone |
| Docker multi-stage build pode ter problemas com node_modules | Média | Baixo | Usar npm workspaces com hoisting; testar em CI |

## Decisões Já Tomadas

1. Manter `composite: true` — benefício de build incremental supera complexidade
2. Agent traces: começar só com OpenCode (stack do projeto)
3. Testes: mockar LLM, não usar chamadas reais
4. Docker: multi-stage build (build + runtime)
5. Branch única: `improve/post-review-fixes` (não uma branch por issue)
6. PR único: todas as mudanças em um PR (para revisão holística)

---

## Steps e Tasks

| Step | Tasks | Prioridade | Paralelizável? |
|------|-------|------------|----------------|
| [001_fix-build-and-ci](./001_fix-build-and-ci/) | 3 tasks | 🔴 Imediata | Tasks 002 e 003 em paralelo |
| [002_implement-agent-traces](./002_implement-agent-traces/) | 2 tasks | 🟠 Curto prazo | Com Step 003 |
| [003_complete-pre-metrics](./003_complete-pre-metrics/) | 3 tasks | 🟠 Curto prazo | Com Step 002 |
| [004_add-core-tests](./004_add-core-tests/) | 4 tasks | 🟠 Curto prazo | Após Steps 002-003 |
| [005_docker-and-docs](./005_docker-and-docs/) | 5 tasks | 🟡 Longo prazo | Com Step 004 |
