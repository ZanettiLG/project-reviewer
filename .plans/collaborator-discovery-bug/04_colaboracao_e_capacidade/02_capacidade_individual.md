# Task 02 - Capacidade Individual

## Status
in_progress

## Objetivo
Avaliar a capacidade tecnica observada por colaborador com metricas deterministicas e validacao qualitativa, sem confundir com popularidade ou volume bruto.

## Contexto
### Estado Atual
Atualmente a capacidade individual e avaliada 100% pelo LLM no `profileContributor`, que recebe dados brutos e produz:

| Campo | Fonte | Problema |
|---|---|---|
| `codeQualityScore` (0-100) | LLM avalia baseado em 6 criterios no prompt | **100% subjetivo**, sem calibracao contra dados |
| `codeQualityScore` criterios | prompt diz: commit size, message quality, PR merge time, reviews received, test ratio, consistency | Nao ha dados reais de reviews recebidas no contexto |
| `strengths` | LLM infere | Subjetivo, sem base quantitativa |
| `areasForImprovement` | LLM infere | Subjetivo, sem base quantitativa |
| `expertiseAreas` | LLM infere de diretorios | Poderia ser deterministico |
| `role` | LLM classifica: core_maintainer/frequent/occasional/newcomer | Regras existem em `contributor.ts:75-92` para normalizar, mas a classificacao inicial e do LLM |

### Dados Disponiveis
- `commitsRaw[].author`, `.fileList`, `.insertions`, `.deletions`, `.message`, `.date`
- `preComputedMetrics.commitsPerAuthor[]` — metricas por autor
- `collaborationSnapshot` com `representativeCommits`, `prSummaries`
- `ContributorProfileSchema` com campos qualitativos e quantitativos
- `ContributionMetricSchema` com `quantitative` e `qualitative`

## Escopo
- Propor metricas deterministicas de capacidade tecnica por colaborador.
- Definir scoring composto (deterministico + LLM).
- Propor perfil tecnico individual que alimente a sintese final.

## Fora De Escopo
- Nao escrever o relatorio final.
- Nao implementar codigo.

## Instrucoes De Execucao
1. Leia `packages/core/src/models/contributor.ts` — `ContributorProfileSchema`.
2. Leia `packages/pipeline/src/prompts/contributor.ts` — como LLM avalia codeQualityScore.
3. Leia `packages/pipeline/src/analysis/contributor.ts` — `buildContributorContext` e `profileContributor`.
4. Leia `packages/pipeline/src/collection/pre-metrics.ts` — `commitsPerAuthor`.
5. Leia `packages/pipeline/src/analysis/synthesis.ts` — como `codeQualityScore` e usado no relatorio.
6. Registre o modelo proposto na secao "Proposta".

## Criterios De Aceite
- O perfil deve ser descritivo, justificavel e derivado de evidencias.
- Deve separar o que e deterministico do que e LLM.
- Nao deve confundir volume de commits com capacidade tecnica.

## Proposta

### 1. Score de Capacidade Composto

O `codeQualityScore` deve ser um score composto com 2 componentes:

```
codeQualityScore = (deterministicScore * 0.6) + (llmScore * 0.4)
```

#### Componente Deterministico (0-100)

```typescript
function computeDeterministicScore(commits, prs): number {
  const scores = {
    // Tamanho medio de commit (menor = mais focado = melhor)
    commitFocusScore: normalize(
      avgLinesPerCommit,
      { good: 50, acceptable: 150, poor: 300 }
    ), // peso: 20

    // Qualidade da mensagem (conventional commits)
    messageQualityScore:
      conventionalCommitRatio * 100, // peso: 15

    // Consistencia (regularidade de contribuicao)
    consistencyScore:
      (activeMonths / totalMonthsSinceFirst) * 100, // peso: 15

    // Amplitude de areas (versatilidade)
    breadthScore: normalize(
      uniqueAreasTouched,
      { good: 5, acceptable: 3, poor: 1 }
    ), // peso: 10

    // Mix de tipos de contribuicao (features + fixes + refactors)
    contributionMixScore:
      (1 - Math.abs(0.5 - typeDistribution.feature / totalTypes)) * 100, // peso: 10

    // Mix deve ter diversidade minima
    diversityScore: calculateDiversityIndex(typeDistribution), // peso: 10

    // Testes (proporcao de commits com test files)
    testAwarenessScore:
      testCommitRatio * 100, // peso: 10

    // Longevidade (anos de contribuicao)
    longevityScore: normalize(
      activeYears,
      { good: 3, acceptable: 1, poor: 0.5 }
    ), // peso: 5

    // Responsividade a feedback (se PRs tem mudancas solicitadas e implementadas)
    // So computavel com dados reais de PR review (Task 01)
    responsivenessScore: 50, // placeholder, peso: 5
  };

  const weights = [20, 15, 15, 10, 10, 10, 10, 5, 5];
  const values = Object.values(scores);

  return weightedAverage(values, weights);
}
```

#### Componente LLM (0-100)

O LLM mantem a avaliacao qualitativa, mas **com contexto enriquecido**:
- Recebe o `deterministicScore` como baseline
- Recebe `areaOwnership` e `handoffs` (Task 01)
- Avalia apenas o que e qualitativo: revisao de codigo, resolucao de problemas, qualidade das solucoes

### 2. Perfil Tecnico Individual

```typescript
interface TechnicalProfile {
  // Identificacao
  canonicalUsername: string;
  displayName: string;

  // Escopo de contribuicao
  primaryAreas: string[];           // areas com maior volume de commits
  ownedAreas: string[];             // areas onde e o principal contribuidor (>50%)
  secondaryAreas: string[];         // areas com contribuicoes esporadicas
  areaBreadth: number;             // total de areas unicas tocadas

  // Volume (deterministico)
  totalCommits: number;
  totalLinesAdded: number;
  totalLinesDeleted: number;
  avgCommitSize: number;           // linhas por commit
  medianCommitSize: number;

  // Qualidade (deterministico + LLM)
  codeQualityScore: number;
  conventionalCommitRatio: number; // deterministico
  testCommitRatio: number;         // deterministico
  avgCommitMessageLength: number;

  // Temporal
  firstCommitDate: string;
  lastActiveDate: string;
  activeMonths: number;
  totalMonthsSinceFirst: number;
  consistencyScore: number;
  activityPhases: CollaboratorPhase[];

  // Colaboracao
  collaborationPattern: CollaborationPattern;
  workedWith: string[];
  reviewCount: number;              // (quando dados de PR review disponiveis)
  reviewApprovalRate: number;

  // Especializacao
  specializationScore: number;      // 0-100: o quanto e especialista vs generalista
  // 100 = 100% dos commits em 1 area
  // 0 = commits igualmente distribuidos

  // Resiliência do projeto (em relacao a este contribuidor)
  busFactorContribution: number;    // se este autor sair, quantas areas perdem >50% coverage
  isCriticalContributor: boolean;

  // Avaliacao qualitativa (LLM)
  strengths: string[];
  areasForImprovement: string[];
}
```

### 3. Especializacao vs Generalista

```
specializationScore = sum(areaShare[i]^2) * 100  // Herfindahl-Hirschman Index (HHI)

onde areaShare[i] = commits na area i / totalCommits
```

Interpretacao:
- `HHI > 60`: Especialista (maioria dos commits em 1-2 areas)
- `HHI 30-60`: Hibrido
- `HHI < 30`: Generalista (commits distribuidos)

### 4. Regras de Classificacao de Role (Aprimorado)

Substituir o atual `normalizeRole` em `contributor.ts:75-92` por:

```typescript
function classifyRole(profile: TechnicalProfile): Role {
  const {
    activeMonths, totalMonthsSinceFirst,
    totalCommits, ownedAreas, areaBreadth,
    reviewCount, totalPRs, collaborationPattern
  } = profile;

  // core_maintainer: ativo >50% do tempo + toca areas criticas + revisa outros
  if (activeMonths / totalMonthsSinceFirst > 0.5
    && ownedAreas.length >= 2
    && (reviewCount > 5 || collaborationPattern === "lead" || collaborationPattern === "reviewer")) {
    return "core_maintainer";
  }

  // frequent_contributor: consistente mas sem dominancia
  if (totalCommits > 20 && activeMonths > 3) {
    return "frequent_contributor";
  }

  // newcomer: recente, atividade crescente
  if (totalMonthsSinceFirst <= 3 || totalCommits <= 10) {
    return "newcomer";
  }

  // occasional_contributor: contribuicoes esporadicas
  return "occasional_contributor";
}
```

### 5. Integracao com o Pipeline

1. **State**: Adicionar `technicalProfiles: Record<string, TechnicalProfile>` ao `ReviewerState`
2. **Novo modulo**: `packages/pipeline/src/collection/profile-metrics.ts`
   - `computeTechnicalProfile(commits, prs, areaOwnership, handoffs, collaborationSnapshot): TechnicalProfile`
   - `computeDeterministicScore(technicalProfile): number`
   - `classifyRole(technicalProfile): Role`
   - `computeHHI(areaDistribution): number`
3. **Graph**:
   - Novo node `computeTechnicalProfiles` entre `computeCollaborationMetrics` e `fanOutContributors`
   - `profileContributor` recebe `technicalProfile` pre-computado como contexto
   - LLM enriquece com avaliacao qualitativa e retorna `codeQualityScore` final (media com deterministico)
4. **Prompts**: `contributor.ts` prompt atualizado para incluir deterministicScore como baseline
5. **Report**: `contributorSummaries` usa `technicalProfile.codeQualityScore` em vez de LLM puro
