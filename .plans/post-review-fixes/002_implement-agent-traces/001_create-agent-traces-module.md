# 001 Create Agent Traces Module

## Status

pending

## Objective

Criar `packages/pipeline/src/collection/agent-traces.ts` com parser para traces do OpenCode. O módulo deve ser opcional — se não houver traces, o pipeline continua normalmente.

## Context

A ARCHITECTURE.md (§3.1.7) define Agent Trace Ingestion como fonte de dados opcional. Coding agents (OpenCode, Claude Code, Aider, Copilot) produzem logs que revelam como o código foi escrito — ferramentas usadas, arquivos editados, erros, intervenções humanas.

O schema `AgentTraceSchema` já existe em `packages/core/src/state.ts`. O state `agentTraces` já existe no `ReviewerState`. Falta apenas o código de coleta.

**Foco inicial**: OpenCode (stack do projeto usa DeepSeek V4 Flash). Formato: `~/.local/share/opencode/sessions/*.jsonl`.

## Scope

- `packages/pipeline/src/collection/agent-traces.ts` (novo)
- `packages/pipeline/src/collection/__tests__/agent-traces.test.ts` (novo)

## Out of Scope

- Parsers para Claude Code, Aider, Copilot (futuro)
- UI para visualizar traces
- Impacto dos traces no scorecard (já implementado no schema)

## Dependencies

- Step 001 (build fix) concluído

## Can Run in Parallel With

- Step 003 (complete pre-metrics)

## Cannot Run in Parallel With

- `002_integrate-into-pipeline.md` (depende deste)

## Execution Instructions

1. Criar `packages/pipeline/src/collection/agent-traces.ts`
2. Implementar função `collectAgentTraces(repoPath: string, commits: CommitData[]): AgentTrace[]`:
   - Procurar por `~/.local/share/opencode/sessions/` ou `AGENTS.md` no repo
   - Se encontrado, parsear arquivos `.jsonl`
   - Para cada sessão, extrair:
     - `agent`: "opencode"
     - `sessionId`: do nome do arquivo
     - `timestamp`: do primeiro turno
     - `taskDescription`: inferir da primeira mensagem do usuário
     - `filesEdited`: extrair de tool_calls do tipo file_edit
     - `toolCalls`: contar por tipo de tool
     - `errors`: contar tool_calls com erro
     - `humanInterventions`: contar aprovações/inputs
   - Linkar com commits via timestamp (+/- 5 min) ou heurística de mensagem
3. Criar fixture de teste: arquivo JSONL de exemplo com 3 sessões
4. Escrever testes unitários:
   - Parser extrai campos corretamente
   - Sessões sem arquivos editados retornam array vazio
   - Linking com commits funciona por timestamp
   - Retorna array vazio se diretório não existe (graceful degradation)

## Acceptance Criteria

- [ ] `agent-traces.ts` existe e exporta `collectAgentTraces`
- [ ] Parser do OpenCode extrai: sessionId, timestamp, taskDescription, filesEdited, toolCalls, errors, humanInterventions
- [ ] Linking com commits funciona (timestamp matching)
- [ ] Retorna `[]` se diretório de sessões não existe (não quebra)
- [ ] `agent-traces.test.ts` tem pelo menos 5 testes
- [ ] `npm run build` passa

## Validation

```bash
npm run build -w @reviewer/pipeline
npx vitest run packages/pipeline/src/collection/__tests__/agent-traces.test.ts
```

## Expected Result

Módulo de agent traces funcional, com parser OpenCode e testes. Feature é opcional — pipeline funciona sem traces.
