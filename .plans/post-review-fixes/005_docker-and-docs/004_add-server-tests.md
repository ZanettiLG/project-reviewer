# 004 Add Server Tests

## Status

pending

## Objective

Adicionar testes unitários para o pacote `server/` (Hono) usando `hono/testing`.

## Context

O pacote `server/` não tem nenhum teste. Rotas Hono sem testes são frágeis a regressões. O Hono fornece utilitários de teste oficiais (`hono/testing`) que permitem testar rotas sem iniciar um servidor real.

## Scope

- `packages/server/src/__tests__/` (novo diretório)
- `packages/server/package.json` (adicionar devDependencies)

## Out of Scope

- Testes de SSE streaming
- Testes de integração com pipeline real
- 100% de cobertura

## Dependencies

- Step 001 (build fix) concluído

## Can Run in Parallel With

- `001_dockerize.md`
- `002_update-architecture-doc.md`
- `003_add-frontend-tests.md`
- `005_api-docs-and-changelog.md`

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

1. Instalar devDependencies:
   ```bash
   npm install -D vitest -w @reviewer/server
   ```
2. Criar `packages/server/src/__tests__/routes.test.ts`:
   - Testar `GET /health` retorna `{ status: "ok" }` com 200
   - Testar `POST /api/review` com body inválido retorna 400
   - Testar `GET /api/review/:id` com ID inexistente retorna 404
   - Testar CORS headers estão presentes
3. Usar `hono/testing` (`testClient` ou `app.request`)
4. Adicionar script `test` ao `packages/server/package.json`
5. Rodar testes

## Acceptance Criteria

- [ ] `packages/server/package.json` tem `vitest` como devDependency
- [ ] Pelo menos 4 testes passando
- [ ] `npm test -w @reviewer/server` funciona

## Validation

```bash
npm test -w @reviewer/server
```

## Expected Result

Testes básicos de servidor configurados e passando, cobrindo health check, validação de input, e CORS.
