# 004 E2E Integration Test

## Status

pending

## Objective

Criar um teste de integração end-to-end que execute o pipeline completo contra um repositório de controle pequeno e conhecido.

## Context

Nenhum teste exercita o pipeline de ponta a ponta. Um teste E2E garante que:
1. O StateGraph compila e executa sem erros
2. Dados fluem corretamente entre os 5 estágios
3. O relatório final é gerado no formato esperado

## Scope

- `packages/pipeline/src/__tests__/e2e.test.ts` (novo)
- `tests/test-data/` (repo de controle, se necessário)

## Out of Scope

- Teste com LLM real (usar mock)
- Teste com GitHub API real (usar mock)

## Dependencies

- Steps 002 e 003 concluídos

## Can Run in Parallel With

- Tasks 001-003 do Step 004

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

1. Criar fixture de dados que simula um repositório pequeno:
   - 10 commits de 3 autores
   - 3 PRs
   - 2 releases/tags
   - README.md fake
2. Mockar todos os LLM calls (`createStructuredModel`) para retornar JSON fixo
3. Mockar `simple-git` para retornar dados da fixture
4. Mockar `@octokit/rest` para retornar dados da fixture
5. Invocar o grafo com `reviewerGraph.invoke({ repoUrl: "https://github.com/test/repo" })`
6. Verificar:
   - State final tem `finalReportMd` não vazio
   - State final tem `finalReportJson` com estrutura esperada
   - `contributorProfiles.length > 0`
   - `contributionMetrics.length > 0`
   - `errors.length === 0`
7. Rodar teste

## Acceptance Criteria

- [ ] `e2e.test.ts` existe
- [ ] Teste invoca o grafo completo e verifica saída
- [ ] Relatório é gerado sem erros
- [ ] Tempo de execução < 30s (com mocks)

## Validation

```bash
npx vitest run packages/pipeline/src/__tests__/e2e.test.ts
```

## Expected Result

Teste E2E que valida o pipeline completo com dados mockados, garantindo que alterações futuras não quebram o fluxo de dados entre estágios.
