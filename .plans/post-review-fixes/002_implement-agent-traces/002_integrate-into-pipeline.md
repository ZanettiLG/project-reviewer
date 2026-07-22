# 002 Integrate Agent Traces into Pipeline

## Status

pending

## Objective

Integrar o módulo `collectAgentTraces` no nó `collectData` do pipeline e verificar que os dados fluem corretamente até o relatório final (Stage 4).

## Context

O módulo `agent-traces.ts` (criado na task 001) precisa ser chamado durante a coleta de dados (Stage 0). O state `agentTraces` já existe no `ReviewerStateSchema`. Os traces devem:
1. Ser coletados em `collectData` (junto com git/GitHub)
2. Ser usados em Stage 2 (contributor: % de commits com agente)
3. Ser usados em Stage 3 (contribution: foi gerado por agente?)
4. Aparecer no relatório final (Stage 4: estatísticas de uso de agentes)

## Scope

- `packages/pipeline/src/collection/index.ts` (integrar chamada)
- `packages/pipeline/src/analysis/contributor.ts` (verificar se já usa os dados)
- `packages/pipeline/src/analysis/synthesis.ts` (verificar se já reporta)

## Out of Scope

- Novos campos no schema (já existem)
- UI para agent traces

## Dependencies

- `001_create-agent-traces-module.md` (módulo precisa existir)

## Can Run in Parallel With

Nenhuma (depende da task 001 deste step).

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

1. Ler `packages/pipeline/src/collection/index.ts` — encontrar o nó `collectData`
2. Adicionar chamada a `collectAgentTraces(repoPath, commitsRaw)` e armazenar em `state.agentTraces`
3. Verificar `analysis/contributor.ts`: o prompt já inclui dados de agentes? Se não, adicionar ao contexto.
4. Verificar `analysis/contribution.ts`: o campo `agentAssisted` já é populado? Se não, usar os traces para marcá-lo.
5. Verificar `analysis/synthesis.ts`: o `agentAssistedPercent` já é computado? Se não, adicionar.
6. Rodar build e testes

## Acceptance Criteria

- [ ] `collectData` chama `collectAgentTraces` e popula `state.agentTraces`
- [ ] Dados de agentes aparecem no contexto do Stage 2 (contributor profile)
- [ ] Commits linkados a traces são marcados como `agentAssisted: true` no Stage 3
- [ ] Relatório final inclui `agentAssistedPercent` e `topAgents`
- [ ] Pipeline funciona normalmente sem traces (array vazio)
- [ ] `npm run build && npm test` passam

## Validation

```bash
npm run build && npm test
# Teste manual: rodar pipeline contra repo que tem AGENTS.md
npm run cli -- run <repo-url>
```

## Expected Result

Agent traces fluem da coleta até o relatório final. Contribuidores que usam agentes têm isso refletido no perfil. Relatório mostra % de commits assistidos por IA.
