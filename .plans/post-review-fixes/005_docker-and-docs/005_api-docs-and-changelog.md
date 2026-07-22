# 005 API Documentation and Changelog

## Status

pending

## Objective

1. Documentar as rotas da API do servidor Hono usando OpenAPI/Swagger
2. Criar `CHANGELOG.md` para o projeto Reviewer

## Context

- **API docs**: As rotas do servidor não são documentadas. Swagger/OpenAPI facilitaria consumo por terceiros e testes.
- **CHANGELOG**: O projeto não tem changelog. Com as mudanças deste plano, é o momento ideal para iniciar um.

## Scope

- `packages/server/src/routes/` (adicionar anotações OpenAPI)
- `packages/server/package.json` (adicionar dependência swagger)
- `CHANGELOG.md` (novo, raiz)

## Out of Scope

- OpenAPI spec completa com todos os schemas
- Automação de changelog (conventional-changelog)

## Dependencies

- Step 004 concluído (testes do servidor)

## Can Run in Parallel With

- `001_dockerize.md`
- `002_update-architecture-doc.md`
- `003_add-frontend-tests.md`
- `004_add-server-tests.md`

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

### API Docs

1. Instalar `@hono/zod-openapi` ou similar:
   ```bash
   npm install @hono/swagger-ui -w @reviewer/server
   ```
2. Adicionar rota `GET /api/docs` que serve Swagger UI
3. Adicionar rota `GET /api/docs/json` que serve o schema OpenAPI JSON
4. Anotar rotas existentes com descrições OpenAPI:
   - `POST /api/review` — iniciar revisão
   - `GET /api/review/:id/stream` — SSE progress stream
   - `GET /api/review/:id/report` — obter relatório final

### CHANGELOG

5. Criar `CHANGELOG.md` baseado no formato Keep a Changelog
6. Primeira entrada: `[Unreleased]` com as mudanças deste plano
7. Estrutura: Added, Changed, Fixed, Removed

## Acceptance Criteria

- [ ] `GET /api/docs` serve Swagger UI
- [ ] `GET /api/docs/json` retorna schema OpenAPI JSON
- [ ] Rotas principais documentadas com descrições
- [ ] `CHANGELOG.md` existe
- [ ] Primeira entrada `[Unreleased]` lista as mudanças planejadas

## Validation

```bash
npm run dev:server
curl http://localhost:3000/api/docs/json | jq .info.title
```

## Expected Result

API documentada com OpenAPI/Swagger, acessível via `/api/docs`. CHANGELOG.md iniciado com histórico de versões.
