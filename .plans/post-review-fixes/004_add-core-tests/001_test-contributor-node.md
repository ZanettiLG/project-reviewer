# 001 Test Contributor Node

## Status

pending

## Objective

Criar testes unitários para `packages/pipeline/src/analysis/contributor.ts` — o nó que gera perfis de colaboradores via LLM (Stage 2).

## Context

O nó `profileContributor` é um dos mais complexos do pipeline: recebe dados de um colaborador, invoca LLM com prompt detalhado, e retorna `ContributorProfile`. Atualmente, **não tem nenhum teste**.

Estratégia: mockar o LLM com respostas fixas (JSON válido), testar a lógica de montagem de contexto e parsing de resposta.

## Scope

- `packages/pipeline/src/analysis/__tests__/contributor.test.ts` (novo)

## Out of Scope

- Testes de integração com LLM real
- Testes do prompt (já validado manualmente nos 11 relatórios gerados)

## Dependencies

- Steps 002 e 003 concluídos (código novo precisa existir)

## Can Run in Parallel With

- `002_test-project-history-node.md`
- `003_test-dispatch-and-scorecard.md`

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

1. Criar `packages/pipeline/src/analysis/__tests__/contributor.test.ts`
2. Usar `vi.mock` para mockar `createStructuredModel` e `invokeStructured`
3. Testes mínimos:
   - **Contexto inclui todos os campos esperados**: verificar que o prompt contém username, activity summary, timeline, PR history
   - **Resposta válida do LLM é parseada corretamente**: mock retorna JSON válido de `ContributorProfile`
   - **Resposta inválida (JSON malformado)**: o nó lida com erro gracefulmente
   - **Contribuidor sem PRs**: não quebra
   - **Dados de agent traces presentes**: aparecem no contexto
   - **Collaboration snapshot**: verificar que peer overlap e shared areas são computados
4. Rodar testes

## Acceptance Criteria

- [ ] `contributor.test.ts` existe com pelo menos 6 testes
- [ ] Todos os testes passam
- [ ] Cobertura de `contributor.ts` ≥ 80%

## Validation

```bash
npx vitest run packages/pipeline/src/analysis/__tests__/contributor.test.ts
```

## Expected Result

Testes unitários para o nó contributor, mockando LLM e validando montagem de contexto e parsing de resposta.
