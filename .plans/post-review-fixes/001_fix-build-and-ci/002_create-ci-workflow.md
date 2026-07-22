# 002 Create CI Workflow

## Status

pending

## Objective

Criar GitHub Actions workflow (`.github/workflows/ci.yml`) com os passos: checkout → install → typecheck → test.

## Context

O projeto não tem CI/CD. Sem CI, regressões de build e testes não são detectadas automaticamente. O workflow deve rodar em push e pull request para `main`.

## Scope

- `.github/workflows/ci.yml` (novo)

## Out of Scope

- Deploy automático
- Docker build no CI
- Matrix de versões Node
- Code coverage reporting (pode ser adicionado depois)

## Dependencies

- Task `001_fix-tsconfig-build` deve estar concluída (typecheck precisa passar)

## Can Run in Parallel With

- `003_add-octokit-throttling.md`

## Cannot Run in Parallel With

Nenhuma (mas depende de 001_fix-tsconfig-build estar pronto).

## Execution Instructions

1. Criar `.github/workflows/ci.yml`
2. Configurar trigger: `push` para `main` e `pull_request` para `main`
3. Jobs:
   - `build`: ubuntu-latest, Node 22, npm ci, npm run typecheck, npm run build, npm test
   - Cache de `node_modules` com `actions/setup-node@v4` + cache npm
4. Usar `npm ci` (não `npm install`) para reprodutibilidade

## Acceptance Criteria

- [ ] `.github/workflows/ci.yml` existe
- [ ] Workflow tem jobs: checkout → setup-node → npm ci → typecheck → build → test
- [ ] Triggers: push e pull_request para main
- [ ] Usa Node.js 22

## Validation

```bash
# Validar syntax do workflow (local)
# Push para branch e verificar se Actions dispara
```

## Expected Result

Arquivo `.github/workflows/ci.yml` funcional que roda typecheck, build e testes automaticamente.
