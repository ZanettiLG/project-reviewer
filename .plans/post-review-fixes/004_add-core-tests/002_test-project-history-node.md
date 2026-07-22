# 002 Test Project History Node

## Status

pending

## Objective

Criar testes unitários para `packages/pipeline/src/analysis/project-history.ts` — o nó que reconstrói a história do time e das colaborações.

## Context

O nó `analyzeProjectHistory` é um nó adicional (não documentado na ARCHITECTURE.md original) que enriquece o `ProjectProfile` com dados de colaboração, fases de desenvolvimento e episódios de colaboração. Não tem testes.

## Scope

- `packages/pipeline/src/analysis/__tests__/project-history.test.ts` (novo)

## Out of Scope

- Testes do nó `analyzeProject` (já tem testes em `project.test.ts`)

## Dependencies

- Steps 002 e 003 concluídos

## Can Run in Parallel With

- `001_test-contributor-node.md`
- `003_test-dispatch-and-scorecard.md`

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

1. Criar `packages/pipeline/src/analysis/__tests__/project-history.test.ts`
2. Testes mínimos:
   - **Linha do tempo de colaboração é construída**: verificar que fases são identificadas
   - **Episódios de colaboração**: contribuidores que trabalharam nos mesmos arquivos no mesmo período
   - **Merge de project profiles**: `mergeProjectProfiles` combina baseline com history
   - **History vazio não quebra**: se não há dados suficientes, retorna defaults
   - **Dados de PR enriquecem a análise**: PR reviews e comments são usados
5. Rodar testes

## Acceptance Criteria

- [ ] `project-history.test.ts` existe com pelo menos 5 testes
- [ ] Todos os testes passam

## Validation

```bash
npx vitest run packages/pipeline/src/analysis/__tests__/project-history.test.ts
```

## Expected Result

Testes unitários para o nó project-history, validando reconstrução de timeline e episódios de colaboração.
