# 003 Add File Ownership to Pre-Metrics

## Status

pending

## Objective

Adicionar `fileOwnership` ao `PreComputedMetrics` — para cada autor, quais arquivos ele mais modificou (top-10).

## Context

A ARCHITECTURE.md (§3.1.6, item 7) define:
```
fileOwnership: { username, topFiles: { path, changes }[] }[]
```
Usado por Stage 2 (expertise areas do contribuidor).

Os dados já existem em `commitsPerAuthor` (que tem `files: string[]`). Falta rankear os top files por autor e expor como métrica separada.

## Scope

- `packages/pipeline/src/collection/pre-metrics.ts` (adicionar `fileOwnership`)
- `packages/core/src/state.ts` (adicionar ao `PreComputedMetricsSchema`)
- `packages/pipeline/src/collection/__tests__/pre-metrics.test.ts` (adicionar testes)

## Out of Scope

- Code ownership recommendations (GitHub CODEOWNERS)
- Knowledge silo detection (já feito no synthesis)

## Dependencies

- Step 001 (build fix) concluído

## Can Run in Parallel With

- `001_add-pr-cycle-time.md`
- `002_add-release-cadence.md`

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

1. Adicionar `fileOwnership` ao schema `PreComputedMetricsSchema` em `state.ts`:
   ```typescript
   fileOwnership: z.array(z.object({
     username: z.string(),
     topFiles: z.array(z.object({
       path: z.string(),
       changes: z.number(),
     })),
   })).default(() => [])
   ```
2. Adicionar computação em `computePreMetrics`:
   - Para cada autor em `commitsPerAuthor`, pegar `files` (já computado)
   - Para cada arquivo, contar quantos commits o autor fez naquele arquivo
   - Ranquear por número de mudanças e pegar top-10 (ou `config.preMetrics.ownershipTopFiles`)
   - Usar `resolveCanonicalUsername` para agrupar por identidade canônica
3. Adicionar testes:
   - Autor com 15 arquivos: retorna top-10
   - Autor com 3 arquivos: retorna todos
   - Autores com identidades mescladas: agrupa corretamente
4. Rodar build e testes

## Acceptance Criteria

- [ ] `fileOwnership` aparece no `PreComputedMetricsSchema`
- [ ] `computePreMetrics` retorna `fileOwnership` com top files por autor
- [ ] Top files são ranqueados por número de mudanças
- [ ] Identidades canônicas são respeitadas (merge de aliases)
- [ ] Testes cobrem: múltiplos autores, autor único, merge de identidades
- [ ] `npm run build && npm test` passam

## Validation

```bash
npm run build && npm test
```

## Expected Result

File Ownership disponível nas pré-métricas, enriquecendo os perfis de contribuidores com dados precisos de especialização por área.
