# Task 01 - Particionar Historia

## Status
in_progress

## Objetivo
Definir como particionar o historico completo do repositorio em blocos cronologicos paralelizaveis para analise.

## Contexto
Atualmente o pipeline trata todo o historico de commits como um bloco unico e monolítico. A unica agregacao temporal existente e `commitsPerMonth` em `pre-metrics.ts` (hardcoded para `YYYY-MM`), que alimenta o LLM. Toda inferencia de fases, timelines e marcos e feita pelo LLM a partir de dados mensais brutos.

### Estado Atual

| Aspecto | Situacao |
|---|---|
| commitsPerMonth | `pre-metrics.ts:17-33` — agregado por `c.date.slice(0,7)` (YYYY-MM) |
| timeSeriesGranularity | `config.ts:797-800` — existe no schema mas **nunca e lido** pelo codigo |
| DevelopmentPhaseSchema | `models/project.ts:39-45` — `{ name, period, commitRange: {start, end} }` — populado pelo LLM |
| FeatureSchema | `models/project.ts:18-29` — `{ name, startDate, endDate }` — populado pelo LLM |
| Partitioning real | **Nao existe** — 0 blocos, 0 fatias paralelas |

### Dados Disponiveis
- `commitsRaw[]` com `date` ISO string por commit
- `preComputedMetrics.commitsPerMonth[]` com agregacao mensal
- Tag/release data de `git tag` (se disponivel via simple-git)
- `RepoStatsSchema.firstCommitDate` e `lastCommitDate`
- `config.pipeline.preMetricsConfig.timeSeriesGranularity` (nao usado)

## Escopo
- Propor como o historico deve ser particionado em blocos temporais.
- Definir campos minimos de cada bloco.
- Definir regras de agregacao por bloco.
- Definir necessidade de overlap entre blocos.

## Fora De Escopo
- Nao implementar o particionamento no codigo.
- Nao fazer analise de colaboradores ou perfil tecnico.

## Instrucoes De Execucao
1. Leia `packages/pipeline/src/collection/pre-metrics.ts` para entender o `commitsPerMonth`.
2. Leia `packages/core/src/models/project.ts` para `DevelopmentPhaseSchema` e `FeatureSchema`.
3. Leia `packages/core/src/config.ts` linhas 790-800 para `timeSeriesGranularity`.
4. Leia `packages/pipeline/src/graph.ts` linhas 121-168 para `fanOutContributors`.
5. Leia `packages/pipeline/src/analysis/project.ts` para como `commitsPerMonth` e usado.
6. Proponha a estrategia de particionamento e registre na secao "Proposta".

## Criterios De Aceite
- Os blocos precisam permitir execucao paralela sem perder a continuidade do historico.
- Deve ser deterministico (nao LLM) — baseado em datas, tags ou eventos.
- Deve considerar overlap para evitar que eventos de fronteira sejam perdidos.

## Proposta de Particionamento

### Estrategia: Particionamento Híbrido (Data + Tags)

O historico deve ser particionado usando duas estrategias complementares:

#### Nivel 1: Marcos Naturais (Tags/Releases)
Sempre que o repositorio tiver tags semanticas (ex: `v1.0.0`, `v2.0.0`), usar os commits taggeados como fronteiras naturais de bloco.

Regra:
- Cada tag marca o fim de um bloco e inicio do proximo.
- Bloco N = commits do `tag[N-1].date` (exclusive) ate `tag[N].date` (inclusive).
- Se nao houver tags, cair para Nivel 2.

#### Nivel 2: Particao Temporal (Fallback)
Se nao houver tags, particionar por periodos de tempo.

Regra:
- Usar `config.pipeline.preMetricsConfig.timeSeriesGranularity` (ou padrao `"semester"`).
- Cada bloco cobre exatamente um periodo (ex: "2025-H1", "2025-H2").
- Usar `quarter` (3 meses) como unidade base, com opcao de configurar para `semester` ou `year`.

#### Nivel 3: Particao por Volume (Fallback Extremo)
Se o numero total de commits for muito grande (>2000), particionar em N blocos de aproximadamente ~500 commits cada, mantendo ordem cronologica.

### Estrutura de Cada Bloco

```typescript
interface TimeBlock {
  id: string;                    // ex: "v1.0.0", "2025-H1", "block-003"
  label: string;                 // ex: "Initial Release", "First Half 2025"
  type: "tag" | "temporal" | "volume";
  dateRange: {
    start: string;               // ISO date (inclusive)
    end: string;                 // ISO date (inclusive)
  };
  commitRange: {
    startSha: string;
    endSha: string;
  };
  stats: {
    totalCommits: number;
    totalAuthors: number;
    totalFiles: number;
    linesAdded: number;
    linesDeleted: number;
  };
  overlapWithPrevious?: {
    days: number;                // dias de overlap com bloco anterior
    commitCount: number;         // numero de commits no overlap
  };
}
```

### Regras de Overlap

Para evitar que eventos de fronteira (ex: uma feature que comeca no fim de um bloco e termina no inicio do proximo) sejam perdidos na analise:

- **Overlap fixo de 7 dias** entre blocos consecutivos.
- Os ultimos 7 dias do bloco N sao incluidos como overlap no inicio do bloco N+1.
- O overlap nao conta duplamente nas metricas agregadas do projeto (apenas para contexto do LLM).

### Regras de Agregacao por Bloco

Para cada bloco, pre-computar deterministicamente:

```
commitsNoBloco = commitsRaw.filter(c => c.date >= block.start && c.date <= block.end)
commitsPerMonth = aggregar por YYYY-MM dentro do bloco
commitsPerAuthor = aggregar por author (ja com normalizacao do Step 01)
fileChurn = top arquidos alterados
typeDistribution = conventional commit types
```

### Como Integrar ao Pipeline

1. **Novo modulo**: `packages/pipeline/src/collection/partition.ts`
   - `partitionHistory(commitsRaw, tags, config): TimeBlock[]`
2. **State**: Adicionar `timeBlocks: TimeBlock[]` ao `ReviewerState`
3. **Graph**: Novo node `partitionHistory` entre `collectData` e `analyzeProject`
4. **analyzeProject**: Enviar blocos no lugar de (ou alem de) `commitsPerMonth` bruto
5. **profileContributor**: Opcionalmente receber apenas commits do(s) bloco(s) relevante(s)

### Beneficios
- **Paralelizacao real**: Cada bloco pode ser analisado por um subagent independente
- **Contexto gerenciavel**: LLM recebe periodos menores e mais focados
- **Continuidade preservada**: Overlap garante que eventos de fronteira nao sejam perdidos
- **Deterministico**: Nao depende de LLM para definir os blocos
