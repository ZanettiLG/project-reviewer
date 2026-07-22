# 003 Add Frontend Tests

## Status

pending

## Objective

Adicionar testes unitários para o pacote `web/` (React + Vite + TailwindCSS) usando Vitest + React Testing Library.

## Context

O pacote `web/` não tem nenhum teste. Componentes React sem testes são frágeis a regressões.

## Scope

- `packages/web/src/__tests__/` (novo diretório)
- `packages/web/package.json` (adicionar devDependencies de teste)
- `packages/web/vite.config.ts` (configurar Vitest)

## Out of Scope

- Testes E2E com Playwright
- Testes de snapshot visual
- 100% de cobertura (mínimo 60%)

## Dependencies

- Step 001 (build fix) concluído

## Can Run in Parallel With

- `001_dockerize.md`
- `002_update-architecture-doc.md`
- `004_add-server-tests.md`
- `005_api-docs-and-changelog.md`

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

1. Instalar devDependencies no pacote web:
   ```bash
   npm install -D vitest @testing-library/react @testing-library/jest-dom jsdom -w @reviewer/web
   ```
2. Configurar Vitest no `vite.config.ts` (adicionar `test: { environment: 'jsdom' }`)
3. Criar testes mínimos:
   - `App.test.tsx`: renderiza formulário, botão "Run" começa desabilitado
   - `useReview.test.ts`: hook gerencia estado de review
   - Teste de snapshot ou render básico dos componentes
4. Adicionar script `test` ao `packages/web/package.json`
5. Rodar testes

## Acceptance Criteria

- [ ] `packages/web/package.json` tem `@testing-library/react`, `@testing-library/jest-dom`, `jsdom` como devDependencies
- [ ] `vite.config.ts` configurado para Vitest com jsdom
- [ ] Pelo menos 3 testes passando
- [ ] `npm test -w @reviewer/web` funciona

## Validation

```bash
npm test -w @reviewer/web
```

## Expected Result

Testes básicos de frontend configurados e passando, estabelecendo a infraestrutura para testes futuros.
