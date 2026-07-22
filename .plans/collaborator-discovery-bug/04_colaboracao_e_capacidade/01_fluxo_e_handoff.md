# Task 01 - Fluxo E Handoff

## Status
in_progress

## Objetivo
Modelar o fluxo de desenvolvimento, colaboracao e transferencia de conhecimento entre contribuidores, com metricas deterministicas e analise qualitativa via LLM.

## Contexto
### Estado Atual

| Aspecto | Como Funciona | Problema |
|---|---|---|
| **collaborationSnapshot** | `graph.ts:22-119` — computa `sharedAreas`, `frequentPeers`, `representativeCommits`, `prSummaries` | So existe no fanOut, nao alimenta metricas globais |
| **collaborationPattern** | LLM infere de `solo/pair/reviewer/lead` | Sem dados reais de revisao de PR |
| **collaborationEpisodes** | LLM gera em `analyzeProjectHistory` | Nao validados contra dados reais |
| **PR reviews** | `github-client.ts:32-39` — **nao popula** `reviews` | Campo `reviews: z.array(z.unknown())` existe no schema mas sempre vazio |
| **ownership** | `fileChurn` tem `authors[]` mas nao analisa concentracao | Nao ha metrica de bus factor ou proprietario de area |
| **handoffs** | Apenas mencionado no prompt `project-history.ts:20` | Nunca computado de dados de commit |
| **workedWith** | `contributor.ts:174` — extraido de `frequentPeers`, limitado a 5 | Truncado, pode perder conexoes |
| **sharedHotspots** | `contributor.ts:175` — extraido de `sharedAreas`, limitado a 6 | Idem |

### Dados Disponiveis
- `commitsRaw[].author`, `.fileList`, `.date` — quem alterou o que e quando
- `fileChurn[].authors` — quem toca cada arquivo
- `areaAuthors` (Map<area, Set<authors>>) — em `graph.ts:126`
- `fileAuthors` (Map<file, Set<authors>>) — em `graph.ts:130`
- `collaborationSnapshot` com `sharedAreas`, `frequentPeers` — em `graph.ts`
- `prSummaries` com `mergeHours`, `labels` — em `graph.ts:98-111`
- `timeBlocks` (Step 02) — para analise temporal de colaboracao

## Escopo
- Propor metricas deterministicas de fluxo colaborativo.
- Definir deteccao de handoffs baseada em dados de commit.
- Propor calculo de ownership e bus factor.
- Definir como capturar dados reais de PR review.

## Fora De Escopo
- Nao reavaliar qualidade tecnica (Step 03).
- Nao implementar codigo.

## Instrucoes De Execucao
1. Leia `packages/pipeline/src/graph.ts` linhas 22-119 (`buildContributorCollaborationSnapshot`).
2. Leia `packages/pipeline/src/collection/github-client.ts` — como PRs sao fetchados (sem `reviews`).
3. Leia `packages/core/src/state.ts` — `PRDataSchema` com `reviews: z.array(z.unknown())`.
4. Leia `packages/pipeline/src/collection/pre-metrics.ts` — `fileChurn` com `authors`.
5. Leia `packages/pipeline/src/analysis/contributor.ts` — `buildContributorContext` e `workedWith`/`sharedHotspots`.
6. Leia `packages/core/src/models/contributor.ts` — `ContributorProfileSchema`.
7. Leia `packages/pipeline/src/prompts/project-history.ts` — instrucoes sobre colaboracao.
8. Registre o modelo proposto na secao "Proposta".

## Criterios De Aceite
- O fluxo deve explicar como o trabalho se move entre contribuidores ao longo do tempo.
- Deve ser computavel deterministicamente a partir de dados de commit.
- Deve permitir identificar riscos de concentracao de conhecimento (bus factor).

## Proposta

### 1. Ownership de Areas (Bus Factor)

#### Algoritmo
Para cada area (diretorio top-level), computar:

```typescript
interface AreaOwnership {
  area: string;
  totalCommits: number;
  uniqueAuthors: number;
  busFactor: number;           // minimo de autores que respondem por >80% dos commits
  topContributors: {           // autores ordenados por contribuicao
    author: string;
    commitShare: number;       // 0.0-1.0
    isCritical: boolean;       // true se without them, area fica com <50% coverage
  }[];
  riskLevel: "low" | "medium" | "high" | "critical";
  // critical = busFactor <= 1
  // high = busFactor <= 2
  // medium = busFactor <= 3
  // low = busFactor > 3
}
```

Regras:
- Ordenar commits na area por autor, do maior para menor contribuidor
- Calcular `busFactor = min N tal que top N autores somam >80% dos commits`
- `isCritical = true` se a remocao do autor deixa a area com <50% de cobertura historica
- `riskLevel` conforme thresholds acima

#### Impacto
- Novo modulo: `packages/pipeline/src/collection/ownership.ts`
- State: `areaOwnership: AreaOwnership[]`
- Graph: novo node `computeOwnership` apos `collectData`

### 2. Deteccao de Handoffs

Handoff = quando um autor para de contribuir em uma area e outro assume.

#### Algoritmo
```typescript
interface Handoff {
  area: string;
  fromAuthor: string;
  toAuthor: string;
  handoffDate: string;         // ISO date do primeiro commit do toAuthor na area
  fromLastCommit: string;      // ISO date do ultimo commit do fromAuthor na area
  gapDays: number;             // dias entre fromLastCommit e handoffDate
  handoffType: "smooth" | "abrupt" | "orphan";
  // smooth = gap < 30d
  // abrupt = gap 30-90d
  // orphan = gap > 90d (area ficou abandonada)
  confidence: "high" | "medium" | "low";
  // high = fromAuthor tinha >50% share na area
  // medium = fromAuthor tinha 20-50% share
  // low = fromAuthor tinha <20% share
}
```

Regras:
1. Para cada area, ordenar commits por data
2. Detectar transicoes onde o autor principal muda
3. Calcular gap entre ultimo commit do autor antigo e primeiro do novo
4. Classificar tipo e confianca

#### Impacto
- Novo modulo: `packages/pipeline/src/collection/handoff.ts`
- State: `handoffs: Handoff[]`
- Graph: novo node `detectHandoffs` apos `computeOwnership`

### 3. Captura de Dados de PR Review

#### Problema
`github-client.ts` nao popula `reviews` nem `comments` nos PRs fetchados.

#### Solucao
Expandir `fetchPullRequests` para coletar revisoes:

```typescript
// Em github-client.ts, apos fetchar PRs:
for (const pr of pullRequests) {
  const reviews = await octokit.pulls.listReviews({
    owner, repo, pull_number: pr.number,
  });
  pr.reviews = reviews.data.map(r => ({
    reviewer: r.user?.login ?? "unknown",
    state: r.state,  // "APPROVED" | "CHANGES_REQUESTED" | "COMMENTED"
    submittedAt: r.submitted_at,
  }));
}
```

#### Impacto
- `github-client.ts`: adicionar `fetchPRReviews` ou expandir `fetchPullRequests`
- `state.ts`: preencher `reviews: z.array(z.unknown())` com schema tipado
- `linker.ts`: vincular revisores a colaboradores conhecidos
- `PRDataSchema`: adicionar `reviewers: string[]` e `reviewStates: string[]`

### 4. Metricas de Fluxo Colaborativo

#### Por Projeto
```typescript
interface CollaborationMetrics {
  // Diversidade
  totalContributors: number;
  contributorTurnover: number;       // novos contribuidores nos ultimos 3 meses / total ativo
  busFactorAreas: number;            // quantas areas tem busFactor critico
  handoffCount: number;              // total de handoffs detectados
  smoothHandoffRatio: number;        // handoffs smooth / total

  // Revisao
  prReviewRate: number;              // PRs com review / total PRs
  avgReviewersPerPR: number;
  changesRequestedRate: number;      // PRs com changes_requested / total revisados

  // Concentracao
  ownershipConcentration: number;    // Gini coefficient de distribuicao de commits por area
  soloContributorRatio: number;      // autores que tocam areas sozinhos / total autores

  // Temporal
  collaborationByBlock: {            // alinhado com TimeBlocks do Step 02
    blockId: string;
    uniqueContributors: number;
    newContributors: string[];       // novos na area no bloco
    handoffsInBlock: Handoff[];
  }[];
}
```

#### Por Contribuidor (alem do existente)
```typescript
// Adicoes ao ContributorProfileSchema
interface ExtendedCollaborationData {
  ownedAreas: string[];              // areas onde este autor e o principal contribuidor
  ownedAreaShare: number;            // percentual do projeto que ele "possui"
  handoffInitiations: number;        // quantas vezes passou areas para outros
  handoffReceives: number;           // quantas vezes recebeu areas de outros
  reviewCount: number;               // numero de reviews feitos (dado real, nao LLM)
  reviewApprovalRate: number;        // aprovacoes / total reviews
  isSoloRisk: boolean;               // true se toca areas sozinho sem cobertura
}
```

### 5. Integracao com o Pipeline

1. **github-client.ts**: Adicionar coleta de `reviews` nos PRs
2. **Novo modulo**: `packages/pipeline/src/collection/ownership.ts` — `computeAreaOwnership(commitsRaw, fileChurn): AreaOwnership[]`
3. **Novo modulo**: `packages/pipeline/src/collection/handoff.ts` — `detectHandoffs(commitsRaw, areaOwnership): Handoff[]`
4. **State**: Adicionar `areaOwnership`, `handoffs`, `collaborationMetrics` ao `ReviewerState`
5. **Graph**:
   - `collectData` expandido para coletar PR reviews
   - Novo node `computeCollaborationMetrics` entre `partitionHistory` e `analyzeProject`
6. **Prompts**: Incluir `areaOwnership`, `handoffs` e `collaborationMetrics` no contexto do LLM
7. **Report**: Secao de "Collaboration & Bus Factor" com metricas objetivas
