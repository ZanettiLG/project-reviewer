# 001 Add PR Cycle Time to Pre-Metrics

## Status

pending

## Objective

Adicionar `prStats` ao `PreComputedMetrics` — estatísticas de ciclo de vida dos PRs: tempo até merge, contagem de reviews, contagem de comentários.

## Context

A ARCHITECTURE.md (§3.1.6, item 4) define:
```
prStats: { number, hoursToMerge, reviewCount, commentCount }[]
```
Usado por Stage 1 (eficiência do processo) e Stage 4 (velocity analysis).

Atualmente, `pre-metrics.ts` só computa `prsPerAuthor` (contagem simples). Os dados brutos de PRs (`prsRaw`) já têm `createdAt`, `mergedAt`, `reviews[]`, `comments[]` — falta apenas computar as estatísticas.

## Scope

- `packages/pipeline/src/collection/pre-metrics.ts` (adicionar `prStats`)
- `packages/core/src/state.ts` (adicionar `prStats` ao `PreComputedMetricsSchema`)
- `packages/pipeline/src/collection/__tests__/pre-metrics.test.ts` (adicionar testes)

## Out of Scope

- Métricas de review (approval rate, time to first review) — futuro
- Gráficos de PR cycle time no frontend

## Dependencies

- Step 001 (build fix) concluído

## Can Run in Parallel With

- `002_add-release-cadence.md`
- `003_add-file-ownership.md`

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

1. Adicionar `prStats` ao schema `PreComputedMetricsSchema` em `state.ts`:
   ```typescript
   prStats: z.array(z.object({
     number: z.number(),
     hoursToMerge: z.number().nullable(),
     reviewCount: z.number(),
     commentCount: z.number(),
   })).default(() => [])
   ```
2. Adicionar computação em `computePreMetrics`:
   - Para cada PR, calcular `hoursToMerge` = `(mergedAt - createdAt) / 3600000`
   - `reviewCount` = `reviews.length`
   - `commentCount` = `comments.length`
   - Ordenar por `hoursToMerge` descendente (destaque para PRs lentos)
3. Atualizar interface `PreComputedMetrics` em `pre-metrics.ts`
4. Adicionar testes:
   - PR merged: calcula hoursToMerge corretamente
   - PR não merged: hoursToMerge é null
   - PR sem reviews: reviewCount = 0
   - Ordenação por hoursToMerge
5. Rodar build e testes

## Acceptance Criteria

- [ ] `prStats` aparece no `PreComputedMetricsSchema`
- [ ] `computePreMetrics` retorna `prStats` ordenado
- [ ] `hoursToMerge` é null para PRs não mergeados
- [ ] Testes cobrem casos: merged, open, sem reviews, com múltiplas reviews
- [ ] `npm run build && npm test` passam

## Validation

```bash
npm run build && npm test
```

## Expected Result

PR Cycle Time disponível nas pré-métricas, alimentando os estágios 1 e 4 com dados de eficiência do processo de desenvolvimento.
