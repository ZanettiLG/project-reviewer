# 003 Test Dispatch and Scorecard Nodes

## Status

pending

## Objective

Criar testes unitários para `packages/pipeline/src/analysis/dispatch.ts` e `packages/pipeline/src/analysis/scorecard.ts`.

## Context

- `dispatch.ts`: prepara as contribuições-chave para o Stage 3 (fan-out). Contém `dispatchContributionMetrics` e `buildContributionBatches`.
- `scorecard.ts`: computa scorecards de projeto e contribuidores (quantitativo, sem LLM). Alimenta o relatório final.

Ambos sem testes atualmente.

## Scope

- `packages/pipeline/src/analysis/__tests__/dispatch.test.ts` (novo)
- `packages/pipeline/src/analysis/__tests__/scorecard.test.ts` (novo)

## Out of Scope

- Testes do nó `metricContribution` (já coberto em `contribution.test.ts`)

## Dependencies

- Steps 002 e 003 concluídos

## Can Run in Parallel With

- `001_test-contributor-node.md`
- `002_test-project-history-node.md`

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

### dispatch.test.ts

1. Testar `buildContributionBatches`:
   - 100 items, 5 workers → 5 batches de 20
   - 3 items, 5 workers → 3 batches
   - 0 items → array vazio
   - `maxWorkers` maior que items → 1 item por worker

### scorecard.test.ts

1. Testar `computeProjectScorecard`:
   - Métricas agregadas produzem scores nas 6 dimensões
   - Scores entre 0 e 100
   - Dimensão de segurança com findings críticos → score baixo
2. Testar `computeContributorScorecard`:
   - Perfil de contribuidor gera scores individuais
   - Core maintainer vs newcomer → scores diferentes
   - Sem dados de review → colaboração = 0

## Acceptance Criteria

- [ ] `dispatch.test.ts` existe com pelo menos 4 testes
- [ ] `scorecard.test.ts` existe com pelo menos 4 testes
- [ ] Todos os testes passam

## Validation

```bash
npx vitest run packages/pipeline/src/analysis/__tests__/dispatch.test.ts
npx vitest run packages/pipeline/src/analysis/__tests__/scorecard.test.ts
```

## Expected Result

Testes para dispatch (batching lógico) e scorecard (computação de scores). Cobertura ≥ 80% em ambos os módulos.
