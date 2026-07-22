# 003 Add Octokit Throttling

## Status

pending

## Objective

Adicionar `@octokit/plugin-throttling` ao `packages/pipeline/package.json` e integrá-lo ao cliente GitHub existente (`collection/github-client.ts`).

## Context

A ARCHITECTURE.md (§8) especifica `@octokit/plugin-throttling` como dependência para respeitar rate limits da GitHub API. Atualmente, o cliente GitHub (`collection/github-client.ts`) usa `@octokit/rest` sem throttling. Em repositórios grandes (>100 PRs), isso pode causar falhas por rate limit (403).

## Scope

- `packages/pipeline/package.json` (adicionar dependência)
- `packages/pipeline/src/collection/github-client.ts` (integrar throttling)

## Out of Scope

- Rate limiting no server (API do Reviewer)
- Retry em caso de 403 (throttling previne, não precisa de retry)

## Dependencies

Nenhuma (mas Step 001 deve estar concluído para validação de build).

## Can Run in Parallel With

- `002_create-ci-workflow.md`

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

1. Instalar `@octokit/plugin-throttling` no pacote pipeline:
   ```bash
   npm install @octokit/plugin-throttling -w @reviewer/pipeline
   ```
2. Ler `packages/pipeline/src/collection/github-client.ts` para entender como o Octokit é instanciado
3. Integrar o plugin:
   ```typescript
   import { throttling } from "@octokit/plugin-throttling";
   const OctokitWithThrottling = Octokit.plugin(throttling);
   ```
4. Configurar opções de throttling:
   - `onRateLimit`: log warning
   - `onSecondaryRateLimit`: retry after
   - `minimumSecondaryRateRetryAfter`: number
5. Rodar build e testes para validar

## Acceptance Criteria

- [ ] `@octokit/plugin-throttling` aparece em `packages/pipeline/package.json`
- [ ] Cliente GitHub em `github-client.ts` usa o plugin
- [ ] `npm run build` passa
- [ ] Testes existentes continuam passando
- [ ] Configuração de throttling está documentada em comentário

## Validation

```bash
npm run build -w @reviewer/pipeline
npm test
```

## Expected Result

Cliente GitHub com throttling ativo, prevenindo falhas por rate limit em repositórios grandes.
