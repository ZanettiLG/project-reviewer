# Task 01 - Inventario De Dados

## Status
in_progress

## Objetivo
Mapear todas as fontes de dados que sustentam a descoberta de colaboradores e a analise historica no pipeline do Reviewer.

## Contexto
O pipeline do Reviewer (LangGraph) coleta dados de multiplas fontes para analisar colaboradores:

1. **Git log** (`packages/pipeline/src/collection/git-client.ts`): gera `commitsRaw[]` com `author` (git author_name), `email` (git author_email), `sha`, `date`, `message`, `filesChanged`, `insertions`, `deletions`, `diff`

2. **GitHub API** (`packages/pipeline/src/collection/github-client.ts`): gera `prsRaw[]` e `issuesRaw[]` com `author` = `pr.user.login` / `issue.user.login` (GitHub username)

3. **Linker** (`packages/pipeline/src/collection/linker.ts`): produz `linkedData.authorToUsername` mapeando `commit.email -> commit.author` (first-wins), mas este mapeamento **nunca e usado** no pipeline.

4. **Pre-computed metrics** (`packages/pipeline/src/collection/pre-metrics.ts`): produz `preComputedMetrics.commitsPerAuthor[]` agrupado por `c.author` (raw git author_name). Este dado alimenta o LLM em `analyzeProject`.

5. **analyzeProject** (`packages/pipeline/src/analysis/project.ts`): LLM seleciona `contributorsOfInterest: string[]` baseado nos dados acima. Prompt em `packages/pipeline/src/prompts/project.ts` (linhas 15-16).

6. **fanOutContributors** (`packages/pipeline/src/graph.ts`, linhas 121-169): filtra commits por `commit.author === username` (exact string match!). Tambem filtra PRs por `pr.author === username`.

7. **profileContributor** (`packages/pipeline/src/analysis/contributor.ts`): LLM perfil de um colaborador.

8. **analyzeProjectHistory** (`packages/pipeline/src/analysis/project-history.ts`): merge dos perfis.

9. **Synthesis** (`packages/pipeline/src/analysis/synthesis.ts`): `normalizeActorName` e `contributorMatches` fazem fuzzy match apenas no relatorio final.

## Escopo
- Identificar cada fonte de dados, sua finalidade e confiabilidade.
- Documentar o fluxo de dados entre fontes.
- Identificar lacunas e inconsistencias.

## Fora De Escopo
- Nao propor implementacao de correcoes ainda.
- Nao modificar codigo.

## Instrucoes De Execucao
1. Leia os arquivos mencionados no Contexto para confirmar as fontes.
2. Para cada fonte, documente:
   - Nome da fonte / estrutura de dados
   - Arquivo de origem
   - Finalidade no pipeline
   - Confiabilidade (alta/media/baixa)
   - Formato do identificador de colaborador
   - Lacunas ou problemas conhecidos
3. Identifique qual fluxo exato leva ao bug de "colaborador nao descoberto".
4. Registre o resultado neste arquivo na secao "Resultado".

## Criterios De Aceite
- O inventario deve listar todas as fontes de dados usadas para descoberta de colaboradores.
- Deve ficar claro o que e verdade historica (commits) vs priorizacao (contributorsOfInterest do LLM).
- Deve apontar exatamente onde o bug de omissao de colaboradores ocorre.

## Resultado

### Fontes de Dados para Descoberta de Colaboradores

| # | Fonte | Arquivo | Finalidade | Confiabilidade | ID do Colaborador | Lacunas |
|---|---|---|---|---|---|---|
| 1 | commitsRaw | git-client.ts:29-52 | Fonte da verdade historica | ALTA | `author` = git author_name + `email` | author nao e GitHub username; pode variar entre maquinas |
| 2 | prsRaw | github-client.ts:35 | Dados de PRs | MEDIA | `author` = GitHub login | Nao linkado a git author_name |
| 3 | issuesRaw | github-client.ts:61 | Dados de issues | MEDIA | `author` = GitHub login | Nao linkado a git author_name |
| 4 | linkedData.authorToUsername | linker.ts:35-38 | Mapa email -> author | MEDIA | Chave=email, Valor=author_name | First-wins; nunca usado no pipeline |
| 5 | preComputedMetrics.commitsPerAuthor | pre-metrics.ts:36-47 | Metricas quantitativas p/ LLM | ALTA | Agrupado por `c.author` (raw) | Usa raw author_name sem normalizacao |
| 6 | contributorsOfInterest | project.ts:214 | Lista de priorizados p/ perfil | BAIXA | string[] livre (LLM escolhe) | Pode divergir dos valores reais de commit.author |
| 7 | contributorProfiles | contributor.ts:163-179 | Perfil detalhado do colaborador | MEDIA | `username` do schema | So existe para contributorsOfInterest, nao para todos |

### Fluxo do Bug "Colaborador Ausente"

1. **git log** extrai `author = entry.author_name` (ex: "Alice Silva") e `email`
2. **preComputedMetrics** agrupa por `c.author` = "Alice Silva" — aparece como 1 entry
3. **buildProjectContext()** envia `commitsPerAuthor` para o LLM com nomes como "Alice Silva"
4. **LLM** em `analyzeProject` retorna `contributorsOfInterest: ["alice-dev"]` (GitHub username, nao git author_name!)
5. **fanOutContributors** filtra commits por `commit.author === "alice-dev"` — **ZERO matches!**
6. **profileContributor** recebe `contributorCommits` vazio — colaborador "fantasma"
7. Se "alice-dev" aparece apenas em PRs (GitHub login), seus commits nunca sao atribuidos a ela

### Causa Raiz
**Duas desconexoes**: (a) git author_name vs GitHub username nunca sao linkados, e (b) `contributorsOfInterest` e uma string[] livre sem validacao contra dados reais. O `linkedData.authorToUsername` poderia resolver (a) mas nunca e usado.
