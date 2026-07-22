# 002 Update Architecture Documentation

## Status

pending

## Objective

Atualizar `docs/ARCHITECTURE.md` para refletir o código atual, incluindo o nó `analyzeProjectHistory`, schemas novos, e correções de divergências identificadas na revisão.

## Context

A revisão de 2026-07-21 identificou as seguintes divergências entre ARCHITECTURE.md e código:

1. **§4.1 (Diagrama de Fluxo)**: não mostra o nó `analyzeProjectHistory` entre profileContributor e dispatchContributionMetrics
2. **§3.1.6 (Pre-Computed Metrics)**: lista PR Cycle Time, Release Cadence, File Ownership como existentes — mas não estão implementados (serão após Step 003)
3. **§4.2 (StateSchema)**: não inclui `timeBlocks`, `collaboratorTimelines`, `architectureMetrics`, `securityFindings`, `areaOwnership`, `handoffs`, `collaborationMetrics`
4. **§7 (Estrutura de Diretórios)**: menciona `agent-traces.ts` como "NOVO" mas arquivo não existe (será criado no Step 002)
5. **§8 (Dependências)**: lista `@octokit/plugin-throttling` e `glob` que podem não estar no package.json

## Scope

- `docs/ARCHITECTURE.md` (atualização)

## Out of Scope

- Reescrever o documento do zero
- Adicionar novos diagramas

## Dependencies

- Steps 002 e 003 concluídos (para documentar o que foi implementado)

## Can Run in Parallel With

- `001_dockerize.md`
- `003_add-frontend-tests.md`
- `004_add-server-tests.md`
- `005_api-docs-and-changelog.md`

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

1. Atualizar §4.1 (Diagrama de Fluxo):
   - Adicionar nó `analyzeProjectHistory` entre profileContributor e dispatchContributionMetrics
   - Atualizar fluxo: `analyzeProject → (profileContributor || analyzeProjectHistory)`
2. Atualizar §3.1.6:
   - Marcar PR Cycle Time, Release Cadence, File Ownership como implementados
   - Remover "NOVO" tags
3. Atualizar §4.2 (StateSchema):
   - Adicionar campos novos: timeBlocks, collaboratorTimelines, architectureMetrics, etc.
4. Atualizar §7 (Estrutura):
   - Confirmar agent-traces.ts existe (se Step 002 concluído)
5. Atualizar §8 (Dependências):
   - Confirmar @octokit/plugin-throttling está listado
6. Adicionar nota de versão no topo: "Atualizado em 2026-07-XX para refletir código atual"

## Acceptance Criteria

- [ ] §4.1 mostra o grafo completo com `analyzeProjectHistory`
- [ ] §3.1.6 lista todas as pré-métricas implementadas
- [ ] §4.2 inclui todos os campos do state atual
- [ ] §7 reflete a estrutura real de diretórios
- [ ] §8 lista todas as dependências reais
- [ ] Nota de atualização no topo do documento

## Validation

```bash
# Revisão manual: comparar ARCHITECTURE.md com código
grep -r "analyzeProjectHistory" docs/ARCHITECTURE.md
```

## Expected Result

ARCHITECTURE.md 100% sincronizada com o código atual, servindo como documentação confiável para novos desenvolvedores e agentes.
