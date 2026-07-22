# 002 Add Release Cadence to Pre-Metrics

## Status

pending

## Objective

Adicionar `releaseCadence` ao `PreComputedMetrics` — cadência de releases: intervalo entre releases, commits por release.

## Context

A ARCHITECTURE.md (§3.1.6, item 5) define:
```
releases: { tag, date, commitsSincePrevious, daysSincePrevious }[]
```
Usado por Stage 1 (feature timeline) e Stage 4 (velocity analysis).

Os dados de tags (`git tag`) e releases do GitHub (`GET /repos/{owner}/{repo}/releases`) já são coletados. Falta computar:
- Commits entre tags consecutivas
- Dias entre releases consecutivas

## Scope

- `packages/pipeline/src/collection/pre-metrics.ts` (adicionar `releaseCadence`)
- `packages/core/src/state.ts` (adicionar ao `PreComputedMetricsSchema`)
- `packages/pipeline/src/collection/__tests__/pre-metrics.test.ts` (adicionar testes)

## Out of Scope

- Análise de qualidade das releases (changelog parsing)
- Previsão de próxima release

## Dependencies

- Step 001 (build fix) concluído

## Can Run in Parallel With

- `001_add-pr-cycle-time.md`
- `003_add-file-ownership.md`

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

1. Adicionar `releaseCadence` ao schema `PreComputedMetricsSchema` em `state.ts`:
   ```typescript
   releaseCadence: z.array(z.object({
     tag: z.string(),
     date: z.string(),
     commitsSincePrevious: z.number(),
     daysSincePrevious: z.number().nullable(),
   })).default(() => [])
   ```
2. Adicionar computação em `computePreMetrics`:
   - Receber `tags: { name, sha, date }[]` como parâmetro adicional
   - Ordenar tags por data
   - Para cada tag, contar commits cuja data está entre a tag anterior e esta
   - Calcular dias desde a release anterior
   - Primeira release: `daysSincePrevious = null`, `commitsSincePrevious` = todos até ali
3. Atualizar `collectData` em `collection/index.ts` para passar tags para `computePreMetrics`
4. Adicionar testes:
   - 3 releases espaçadas: calcula corretamente
   - Repo sem releases: array vazio
   - Release única: daysSincePrevious = null
5. Rodar build e testes

## Acceptance Criteria

- [ ] `releaseCadence` aparece no `PreComputedMetricsSchema`
- [ ] `computePreMetrics` retorna `releaseCadence` ordenado por data
- [ ] `daysSincePrevious` é null para primeira release
- [ ] Testes cobrem: múltiplas releases, repo sem tags, release única
- [ ] `npm run build && npm test` passam

## Validation

```bash
npm run build && npm test
```

## Expected Result

Release Cadence disponível nas pré-métricas, permitindo análise de velocidade de entrega e identificação de períodos de aceleração/desaceleração.
