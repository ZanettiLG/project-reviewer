# 001 Dockerize

## Status

pending

## Objective

Criar `Dockerfile` multi-stage e `docker-compose.yml` para o projeto Reviewer (server + web).

## Context

O projeto não tem containerização. Docker facilitaria deploy, CI, e onboarding de novos desenvolvedores.

**Arquitetura alvo**:
- Multi-stage build: stage 1 (build) + stage 2 (runtime)
- Servidor Hono na porta 3000
- Frontend React servido como arquivos estáticos (ou via nginx no mesmo container)

## Scope

- `Dockerfile` (novo, raiz)
- `docker-compose.yml` (novo, raiz)
- `.dockerignore` (novo, raiz)

## Out of Scope

- Kubernetes manifests
- Multi-container (separar server e web)
- Health checks complexos

## Dependencies

- Step 004 concluído (testes passando)

## Can Run in Parallel With

- `002_update-architecture-doc.md`
- `003_add-frontend-tests.md`
- `004_add-server-tests.md`
- `005_api-docs-and-changelog.md`

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

1. Criar `.dockerignore`:
   ```
   node_modules
   dist
   .git
   reviewer-output
   .vscode
   .github
   .plans
   ```
2. Criar `Dockerfile` multi-stage:
   - **Stage 1 (build)**: `node:22-slim`, copiar código, `npm ci`, `npm run build`
   - **Stage 2 (runtime)**: `node:22-slim`, copiar `node_modules` e `dist` do stage 1, expor 3000
   - Entrypoint: `node packages/server/dist/index.js`
   - Servir frontend estático via Hono (já implementado?)
3. Criar `docker-compose.yml`:
   ```yaml
   services:
     reviewer:
       build: .
       ports:
         - "3000:3000"
       env_file:
         - .env
   ```
4. Testar build e run localmente

## Acceptance Criteria

- [ ] `Dockerfile` existe com multi-stage build
- [ ] `docker-compose.yml` existe
- [ ] `.dockerignore` existe
- [ ] `docker compose up` sobe o servidor
- [ ] `curl http://localhost:3000/health` retorna `{"status":"ok"}`

## Validation

```bash
docker compose build
docker compose up -d
curl http://localhost:3000/health
docker compose down
```

## Expected Result

Projeto containerizado, permitindo deploy em qualquer ambiente com Docker.
