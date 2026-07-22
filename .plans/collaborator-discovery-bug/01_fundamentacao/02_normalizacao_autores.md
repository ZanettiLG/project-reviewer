# Task 02 - Normalizacao De Autores

## Status
in_progress

## Objetivo
Definir a regra canonica para identidade de colaboradores: como ligar git author_name, email e GitHub username em uma identidade unica e deterministica.

## Contexto
O pipeline atual trata tres identidades distintas sem conexao:

| Identidade | Fonte | Exemplo | Onde aparece |
|---|---|---|---|
| Git author_name | `git log` author_name | "Alice Silva" | commitsRaw[].author, preComputedMetrics.commitsPerAuthor |
| Git email | `git log` author_email | "alice@company.com" | commitsRaw[].email, linkedData.authorToUsername (chave) |
| GitHub login | GitHub API user.login | "alice-dev" | prsRaw[].author, issuesRaw[].author |

O `linkedData.authorToUsername` (`linker.ts:35-38`) ja mapeia `email -> author_name` (first-wins) mas nunca e utilizado no pipeline para ligar essas identidades.

Em `graph.ts:147`, o filtro `commit.author === username` exige match exato — qualquer diferenca de casing, espaco, ou formato resulta em commits perdidos.

## Escopo
- Propor regras de normalizacao para unificar as tres identidades.
- Considerar dados existentes: `linkedData`, `commit.email`, `commit.author`, PR/issue authors.
- Definir casos de borda (alias, mudanca de nome, emails diferentes, missing email).

## Fora De Escopo
- Nao implementar as correcoes no codigo ainda.
- Nao criar analise de colaboracao.

## Instrucoes De Execucao
1. Leia `packages/pipeline/src/collection/linker.ts` — entenda o `authorToUsername`.
2. Leia `packages/pipeline/src/graph.ts` linhas 121-169 — entenda o fan-out.
3. Leia `packages/pipeline/src/analysis/synthesis.ts` linhas 64-78 — veja o fuzzy match existente.
4. Leia `packages/pipeline/src/collection/pre-metrics.ts` — veja grouping por raw author.
5. Leia `packages/pipeline/src/analysis/project.ts` — veja como context e montado.
6. Proponha regras de normalizacao que resolvam o gap.
7. Registre o resultado neste arquivo na secao "Proposta de Normalizacao".

## Criterios De Aceite
- Um colaborador nao pode desaparecer por diferencas cosmeticas de nome.
- A solucao deve ser deterministica (sem LLM para normalizacao).
- Deve usar dados ja disponiveis (`linkedData`, emails, etc.).
- Deve funcionar para o caso de um autor com git author_name diferente do GitHub username.

## Proposta de Normalizacao

### Regra Central
**Cada commit tem uma tripla (author_name, email, sha)**. Cada **PR/issue tem (github_login)**. A ponte entre eles e o **email**.

### Pipeline Proposto

```
Fase 1: Coleta (linker.ts aprimorado)
  Para cada commit:
    author_name = entry.author_name
    email = entry.author_email (lowercased, trimmed)
    github_login = inferido de linkedData se disponivel

  Construir CanonicalIdentityMap:
    Chave: email (ou author_name se email faltar)
    Valor: { canonicalUsername, aliases[], emails[], githubLogins[] }

Fase 2: Descoberta (pre-metrics.ts aprimorado)
  Agrupar commitsPorAutor usando canonicalUsername em vez de raw author_name
  commitsPerAuthor agora reflete identidades unificadas

Fase 3: Selecao (project.ts + graph.ts aprimorados)
  contributorsOfInterest deve conter canonicalUsername
  fanOutContributors deve buscar commits por qualquer alias do canonical identity

Fase 4: Perfil (contributor.ts)
  profileContributor recebe todos os commits do colaborador
  Profile inclui todos os aliases conhecidos
```

### Regras Especificas

1. **Email como ancora**: Quando dois commits compartilham o mesmo email (case-insensitive), eles sao do mesmo autor
2. **Author name como fallback**: Se email faltar, usar author_name lowercased e trimmed como ancora
3. **GitHub login bridge**: Se um email aparecer em commits e tambem for o email primario do GitHub user, linkar as identidades
4. **Name variance**: Se o mesmo email aparece com "Alice Silva" e "Alice", manter ambos como aliases mas tratar como mesma pessoa
5. **First-seen wins para canonicalUsername**: O primeiro author_name encontrado para um email define o canonicalUsername
6. **Nao usar LLM**: Toda normalizacao deve ser deterministica baseada em string matching e dados disponiveis
7. **Preservar linkedData**: O `authorToUsername` existente deve ser expandido para `authorIdentityMap: Record<string, AuthorIdentity>` onde `AuthorIdentity = { canonicalUsername, aliases, emails, githubLogins }`

### Impacto nos Arquivos

| Arquivo | Mudanca |
|---|---|
| `packages/core/src/state.ts` | Adicionar `authorIdentityMap` ao `LinkedDataSchema` / `ReviewerState` |
| `packages/pipeline/src/collection/linker.ts` | Expandir `buildLinkedData` para gerar `authorIdentityMap` |
| `packages/pipeline/src/collection/pre-metrics.ts` | Agrupar `commitsPerAuthor` por canonical identity |
| `packages/pipeline/src/graph.ts` | Usar `authorIdentityMap` no fanOutContributors para match por alias |
| `packages/pipeline/src/analysis/project.ts` | Passar identities normalizadas no context |
| `packages/core/src/models/project.ts` | `contributorsOfInterest` pode manter string[] mas deve conter canonicalUsername |
