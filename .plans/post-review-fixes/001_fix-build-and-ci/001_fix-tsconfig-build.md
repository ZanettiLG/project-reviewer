# 001 Fix TSConfig Build

## Status

pending

## Objective

Corrigir o erro `TS6310: Referenced project may not disable emit` ao rodar `tsc -b --noEmit`. O build TypeScript deve passar limpo com `npm run typecheck`.

## Context

O `tsconfig.base.json` define `"composite": true`, que exige que projetos referenciados emitam declarações (`.d.ts`). Ao rodar `tsc -b --noEmit`, o flag `--noEmit` conflita com `composite: true`.

**Causa raiz**: `tsconfig.base.json` tem `composite: true` e `npm run typecheck` usa `tsc -b --noEmit`. Composite projects precisam emitir.

**Soluções possíveis**:
1. Separar typecheck de build: `tsc -b` (build, emite) + `tsc --noEmit` (typecheck, sem -b)
2. Criar `tsconfig.typecheck.json` que estende o base mas sem `composite`
3. Usar `tsc -b --emitDeclarationOnly` para build e `tsc -b` para typecheck

## Scope

- `tsconfig.base.json`
- `tsconfig.json` (raiz)
- `packages/*/tsconfig.json` (core, pipeline, server, cli)
- `package.json` (script `typecheck`)

## Out of Scope

- Web package (não referenciado no tsconfig raiz)
- Alterar a estrutura de composite projects (manter `composite: true`)

## Dependencies

Nenhuma.

## Can Run in Parallel With

- `002_create-ci-workflow.md`
- `003_add-octokit-throttling.md`

## Cannot Run in Parallel With

Nenhuma.

## Execution Instructions

1. Ler `tsconfig.base.json`, `tsconfig.json` raiz, e todos os `packages/*/tsconfig.json`
2. Adotar estratégia: criar `tsconfig.typecheck.json` que estende `tsconfig.base.json` mas com `composite: false` e `noEmit: true`
3. Alterar script `typecheck` em `package.json` para usar `tsc -p tsconfig.typecheck.json --noEmit`
4. Manter `tsc -b` (build) com `composite: true` e sem `--noEmit`
5. Verificar: `npm run typecheck` deve passar com 0 erros
6. Verificar: `npm run build` (tsc -b) deve continuar funcionando

## Acceptance Criteria

- [ ] `npm run typecheck` retorna 0 (sem erros TS6310)
- [ ] `npm run build` (tsc -b) continua funcionando e emitindo `.d.ts`
- [ ] Nenhum `tsconfig.json` de pacote quebrado
- [ ] CI hipotético passaria no step de typecheck

## Validation

```bash
npm run typecheck   # deve retornar 0
npm run build       # deve emitir dist/ com .d.ts
npm test            # todos os 174 testes continuam passando
```

## Expected Result

- `tsconfig.typecheck.json` criado na raiz
- `package.json` com script `typecheck` atualizado
- `tsc -b --noEmit` não é mais usado; typecheck usa config separada sem composite
