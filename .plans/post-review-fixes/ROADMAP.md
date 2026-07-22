# ROADMAP — Post-Review Fixes

**Plano**: [README.md](./README.md)
**Status geral**: `pending`
**Última atualização**: 2026-07-21

---

## Estado Geral

| Campo | Valor |
|-------|-------|
| Status | `pending` |
| Início previsto | 2026-07-21 |
| Branch | `improve/post-review-fixes` |
| PR target | `main` |

---

## Steps

| Step | Status | Progresso |
|------|--------|-----------|
| [001_fix-build-and-ci](./001_fix-build-and-ci/) | `pending` | 0/3 |
| [002_implement-agent-traces](./002_implement-agent-traces/) | `pending` | 0/2 |
| [003_complete-pre-metrics](./003_complete-pre-metrics/) | `pending` | 0/3 |
| [004_add-core-tests](./004_add-core-tests/) | `pending` | 0/4 |
| [005_docker-and-docs](./005_docker-and-docs/) | `pending` | 0/5 |

---

## Tasks

### Step 001 — Fix Build and CI

| Task | Status | Responsável |
|------|--------|-------------|
| [001_fix-tsconfig-build](001_fix-build-and-ci/001_fix-tsconfig-build.md) | `pending` | — |
| [002_create-ci-workflow](001_fix-build-and-ci/002_create-ci-workflow.md) | `pending` | — |
| [003_add-octokit-throttling](001_fix-build-and-ci/003_add-octokit-throttling.md) | `pending` | — |

### Step 002 — Agent Traces

| Task | Status | Responsável |
|------|--------|-------------|
| [001_create-agent-traces-module](002_implement-agent-traces/001_create-agent-traces-module.md) | `pending` | — |
| [002_integrate-into-pipeline](002_implement-agent-traces/002_integrate-into-pipeline.md) | `pending` | — |

### Step 003 — Complete Pre-Metrics

| Task | Status | Responsável |
|------|--------|-------------|
| [001_add-pr-cycle-time](003_complete-pre-metrics/001_add-pr-cycle-time.md) | `pending` | — |
| [002_add-release-cadence](003_complete-pre-metrics/002_add-release-cadence.md) | `pending` | — |
| [003_add-file-ownership](003_complete-pre-metrics/003_add-file-ownership.md) | `pending` | — |

### Step 004 — Core Tests

| Task | Status | Responsável |
|------|--------|-------------|
| [001_test-contributor-node](004_add-core-tests/001_test-contributor-node.md) | `pending` | — |
| [002_test-project-history-node](004_add-core-tests/002_test-project-history-node.md) | `pending` | — |
| [003_test-dispatch-and-scorecard](004_add-core-tests/003_test-dispatch-and-scorecard.md) | `pending` | — |
| [004_e2e-integration-test](004_add-core-tests/004_e2e-integration-test.md) | `pending` | — |

### Step 005 — Docker and Docs

| Task | Status | Responsável |
|------|--------|-------------|
| [001_dockerize](005_docker-and-docs/001_dockerize.md) | `pending` | — |
| [002_update-architecture-doc](005_docker-and-docs/002_update-architecture-doc.md) | `pending` | — |
| [003_add-frontend-tests](005_docker-and-docs/003_add-frontend-tests.md) | `pending` | — |
| [004_add-server-tests](005_docker-and-docs/004_add-server-tests.md) | `pending` | — |
| [005_api-docs-and-changelog](005_docker-and-docs/005_api-docs-and-changelog.md) | `pending` | — |

---

## Dependências

```
001_fix-tsconfig-build ──── (sem dependências)
002_create-ci-workflow ──── (sem dependências, paralelo com 001, 003)
003_add-octokit-throttling ─ (sem dependências, paralelo com 001, 002)

── após Step 001 completo ──

001_create-agent-traces ── (depende de Step 001)
002_integrate-into-pipeline ─ (depende de 001_create-agent-traces)

001_add-pr-cycle-time ── (depende de Step 001)
002_add-release-cadence ── (paralelo com 001, 003 do step 003)
003_add-file-ownership ── (paralelo com 001, 002 do step 003)

── após Steps 002 e 003 completos ──

001_test-contributor-node ── (depende de Steps 002, 003)
002_test-project-history ── (paralelo com 001, 003 do step 004)
003_test-dispatch-scorecard ── (paralelo com 001, 002 do step 004)
004_e2e-integration-test ── (paralelo com 001-003 do step 004)

── após Step 004 completo ──

001_dockerize ── (depende de Step 004)
002_update-architecture-doc ── (paralelo com 001, 003-005 do step 005)
003_add-frontend-tests ── (paralelo com 001, 002, 004, 005 do step 005)
004_add-server-tests ── (paralelo com 001-003, 005 do step 005)
005_api-docs-and-changelog ── (paralelo com 001-004 do step 005)
```

---

## Bloqueios Atuais

Nenhum.

---

## Decisões Durante Execução

*(Preencher durante implementação)*

---

## Resultados de Validação

*(Preencher durante implementação)*

---

## Histórico de Atualizações

| Data | Evento |
|------|--------|
| 2026-07-21 | Plano criado a partir da revisão `docs/REVIEW-2026-07-21.md` |
