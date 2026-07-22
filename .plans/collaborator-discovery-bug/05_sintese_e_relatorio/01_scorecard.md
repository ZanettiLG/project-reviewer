# Task 01 - Scorecard

## Status
in_progress

## Objetivo
Definir um sistema de score consolidado e auditavel para o projeto e para os colaboradores, compondo metricas deterministicas de todos os steps anteriores em um unico scorecard.

## Contexto
### Estado Atual
Nao existe um sistema de scorecard consolidado. Scores sao gerados de forma isolada:

| Score | Onde | Como | Problema |
|---|---|---|---|
| classifier.scoreCommit() | `classifier.ts` | Heuristica baseada em keywords + file patterns | So para selecao de contribuicoes, nao e scorecard |
| codeQualityScore | `contributor.ts:37` (LLM) | LLM avalia 0-100 | 100% subjetivo, sem calibracao |
| topContributorsByQuality | `synthesis.ts` | Ordena profiles por codeQualityScore | Herda subjetividade do LLM |
| riskScore | `report.ts:113` (LLM) | LLM gera 0-100 por area | Subjetivo, sem base deterministica |
| aggregateMetrics | `synthesis.ts:101-174` | Computado deterministicamente | So metricas individuais, sem score composto |

### Dados Disponiveis (de Steps 01-04)
- `authorIdentityMap` — normalizacao de identidades (Step 01)
- `timeBlocks` e `collaboratorTimelines` — dados temporais (Step 02)
- `hotspots`, `architectureMetrics`, `testMetrics`, `securityFindings` — dados tecnicos (Step 03)
- `areaOwnership`, `handoffs`, `collaborationMetrics`, `technicalProfiles` — colaboracao (Step 04)
- Schemas existentes: `ReportSchema`, `AggregateMetricsSchema`, `ContributorProfileSchema`

## Escopo
- Definir scorecard do projeto (6 dimensoes + score geral).
- Definir scorecard do colaborador (dimensoes + score geral).
- Pesos, formulas e criterios de interpretacao.
- Integracao com o report schema existente.

## Regra De Interpretacao
- Junior: atende o baseline minimo com escopo pequeno, codigo claro, testes basicos e baixo risco.
- Pleno: excede o baseline com autonomia, consistencia e melhor manejo de complexidade.
- Senior: demonstra ownership, previsibilidade, impacto transversal e decisoes tecnicas justificadas.
- Sem evidencia suficiente, usar `confianca baixa` em vez de punicao especulativa.

## Fora De Escopo
- Nao implementar codigo.
- Nao gerar relatorio markdown (Task 02).

## Instrucoes De Execucao
1. Leia `packages/core/src/models/report.ts` — schemas existentes.
2. Leia `packages/pipeline/src/analysis/synthesis.ts` — `buildAggregateMetrics` e `normalizeReport`.
3. Leia `packages/core/src/models/contributor.ts` — `ContributorProfileSchema`.
4. Leia as propostas dos Steps 01-04 neste plano.
5. Proponha o scorecard na secao "Proposta".

## Criterios De Aceite
- O score precisa ser explicavel e reproduzivel.
- Deve separar componente deterministico de LLM.
- Deve ser integravel ao schema de report existente sem quebrar compatibilidade.

## Proposta

### 1. Scorecard do Projeto

6 dimensoes, cada uma com score 0-100:

```
projectOverallScore = weightedAverage([
  { dim: "technical_quality",    weight: 0.20 },
  { dim: "testing_reliability",  weight: 0.20 },
  { dim: "security_robustness",  weight: 0.20 },
  { dim: "architecture",         weight: 0.15 },
  { dim: "development_flow",     weight: 0.15 },
  { dim: "collaboration",        weight: 0.10 },
])
```

#### Dimensao 1: Technical Quality (0-100)
| Metrica | Fonte | Formula | Peso |
|---|---|---|---|
| Conventional commit ratio | `preMetrics.typeDistribution` | `(feat+fix+refactor+docs+test) / total * 100` | 25% |
| Commit focus (avg size) | `buildAggregateMetrics` | `normalize(avgLinesPerCommit, {good:50, ok:150, bad:300})` | 20% |
| Code quality distribution | `qualityDistribution` | `(excellent*100 + good*70 + adequate*40 + poor*10) / total` | 25% |
| Hotspot score | `hotspots[]` (Step 03) | `1 - (hotspotsCriticos / totalAreas)` | 15% |
| Avg PR time to merge | `avgPrTimeToMergeHours` | `normalize(hours, {good:24, ok:72, bad:168})` | 15% |

#### Dimensao 2: Testing & Reliability (0-100)
| Metrica | Fonte | Formula | Peso |
|---|---|---|---|
| Test file ratio | `buildAggregateMetrics` | `historyTestCommitRatio * 100` | 30% |
| Analyzed test ratio | `analyzedContributionTestRatio` | `ratio * 100` | 20% |
| Area test coverage | `testMetrics.areaCoverage` (Step 03) | `areasComCobertura / totalAreas * 100` | 25% |
| Tests in hotspots | `hotspotTestCoverage` (Step 03) | `hotspotsComTestes / totalHotspots * 100` | 25% |

#### Dimensao 3: Security & Robustness (0-100)
| Metrica | Fonte | Formula | Peso |
|---|---|---|---|
| Security implications | `riskDistribution` | `(1 - (critical+high)/total) * 100` | 30% |
| CVE count | `securityFindings` (Step 03) | `max(0, 100 - cves * 20)` | 25% |
| Secrets found | `secretsFound` (Step 03) | `max(0, 100 - secrets * 25)` | 25% |
| Security keyword commits | `classifier.securityScore` | `normalize(securityRatio, {good:0.05, ok:0.15, bad:0.3})` | 20% |

#### Dimensao 4: Architecture & Maintainability (0-100)
| Metrica | Fonte | Formula | Peso |
|---|---|---|---|
| Architecture pattern clarity | `architecturePattern` | `temPadraoIdentificado ? 80 : 30` | 20% |
| Coupling score | `architectureMetrics.couplingScore` (Step 03) | `100 - couplingScore` | 25% |
| Circular dependencies | `architectureMetrics.circularDeps` (Step 03) | `max(0, 100 - ciclos * 15)` | 20% |
| Module size outliers | `architectureMetrics.moduleSize.outliers` | `max(0, 100 - outliers * 10)` | 15% |
| Layer violations | `architectureMetrics.layerViolations` | `max(0, 100 - violacoes * 20)` | 20% |

#### Dimensao 5: Development Flow (0-100)
| Metrica | Fonte | Formula | Peso |
|---|---|---|---|
| Consistency | `velocityTrend` | `mesesComAtividade / totalMeses * 100` | 30% |
| PR throughput | `avgPrTimeToMergeHours` | `normalize(hours, {good:24, ok:72, bad:168})` | 25% |
| Handoff quality | `handoffs[]` (Step 04) | `handoffsSmooth / totalHandoffs * 100` | 20% |
| Contribution diversity | `typeDistribution` | `(1 - HHI(typeDistribution)) * 100` | 25% |

#### Dimensao 6: Collaboration & Bus Factor (0-100)
| Metrica | Fonte | Formula | Peso |
|---|---|---|---|
| Bus factor (areas criticas) | `areaOwnership` (Step 04) | `(1 - areasCriticas / totalAreas) * 100` | 30% |
| PR review rate | `prReviewRate` (Step 04) | `ratio * 100` | 25% |
| Collaboration diversity | `avgReviewersPerPR` | `normalize(avg, {good:2, ok:1.5, bad:1})` | 20% |
| Contributor turnover | `collaborationMetrics.turnover` | `normalize(turnover, {good:0.3, ok:0.1, bad:0})` | 15% |
| Solo contributor ratio | `soloContributorRatio` | `(1 - ratio) * 100` | 10% |

### 2. Scorecard do Colaborador

```
contributorOverallScore = weightedAverage([
  { dim: "code_quality",      weight: 0.30 },
  { dim: "consistency",       weight: 0.20 },
  { dim: "breadth_depth",     weight: 0.20 },
  { dim: "collaboration",     weight: 0.15 },
  { dim: "longevity",         weight: 0.10 },
  { dim: "test_awareness",    weight: 0.05 },
])
```

#### Dimensoes do Colaborador
| Dimensao | Metrica | Formula | Peso na dim |
|---|---|---|---|
| **Code Quality** | deterministicScore (Step 04) | `computeDeterministicScore()` | 60% |
| | llmCodeQualityScore | do LLM, calibrado | 40% |
| **Consistency** | activeMonths / totalMonths | ratio * 100 | 50% |
| | commitsPerActiveMonth | `normalize(avg, {good:20, ok:10, bad:3})` | 50% |
| **Breadth & Depth** | areaCount | `normalize(areas, {good:5, ok:3, bad:1})` | 40% |
| | specializationScore (HHI) | `HHI > 60 ? 80 : HHI > 30 ? 50 : 30` | 30% |
| | ownedAreas | `count * 20` | 30% |
| **Collaboration** | collaborationPattern | `lead=100, reviewer=80, pair=60, solo=30` | 40% |
| | workedWithCount | `normalize(count, {good:5, ok:3, bad:1})` | 30% |
| | reviewCount (quando disponivel) | `normalize(count, {good:10, ok:5, bad:0})` | 30% |
| **Longevity** | activeYears | `min(years/3, 1) * 100` | 60% |
| | phaseCount | `normalize(phases, {good:3, ok:2, bad:1})` | 40% |
| **Test Awareness** | testCommitRatio | `ratio * 100` | 100% |

### 3. Interpretacao dos Scores

| Score | Classificacao | Cor (relatorio) |
|---|---|---|
| 80-100 | Saudavel | Verde |
| 60-79 | Boa | Verde claro |
| 40-59 | Atencao | Amarelo |
| 20-39 | Critico | Laranja |
| 0-19 | Ruim | Vermelho |

### 4. Integracao com o Report Schema

```typescript
// Adicoes ao AggregateMetricsSchema
projectScorecard: z.object({
  overall: Num0(),
  dimensions: z.object({
    technical_quality: Num0(),
    testing_reliability: Num0(),
    security_robustness: Num0(),
    architecture: Num0(),
    development_flow: Num0(),
    collaboration: Num0(),
  }),
  methodology: z.string(),     // "Composto deterministico + LLM"
}).default({} as any).catch({} as any),
```

```typescript
// Adicoes ao contributorSummaries schema
contributorScorecard: z.object({
  overall: Num0(),
  dimensions: z.object({
    code_quality: Num0(),
    consistency: Num0(),
    breadth_depth: Num0(),
    collaboration: Num0(),
    longevity: Num0(),
    test_awareness: Num0(),
  }),
}).default({} as any).catch({} as any),
```
