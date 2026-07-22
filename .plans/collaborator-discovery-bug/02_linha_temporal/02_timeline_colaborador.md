# Task 02 - Timeline Do Colaborador

## Status
in_progress

## Objetivo
Definir a estrutura da timeline individual de cada colaborador a partir do historico completo de commits.

## Contexto
Atualmente a timeline individual de cada colaborador e inferida exclusivamente pelo LLM no `profileContributor`, que recebe `commitsByMonth` (raw JSON `{ "YYYY-MM": count }`) e produz `activityPhases[]` com `{ period, focus, commitCount, primaryContributionType }`.

### Estado Atual

```
contributor.ts:buildContributorContext()
  |
  +--> First/Last contribution (datas brutas)
  +--> Months active (contagem)
  +--> Monthly Activity (raw JSON de { "YYYY-MM": count })
  +--> Lista completa de commits
  |
  v
LLM produz activityPhases[]
  |
  +--> cada fase: { period, focus, commitCount, primaryContributionType }
```

### Problemas
1. **Tudo via LLM**: Nenhum dado deterministico de timeline e pre-computado — o LLM precisa inferir fases de um JSON bruto
2. **Sem particao temporal**: O colaborador recebe TODOS os commits de uma vez — nao da para analisar periodo por periodo
3. **Sem relacao com blocos do projeto**: Nao ha ligacao entre `activityPhases` do colaborador e `timeBlocks`/`developmentPhases` do projeto
4. **Date range impreciso**: `joinDate` e `lastActiveDate` sao strings livres nao validadas
5. **activityPhases sem overlap**: Fases sao tratadas como mutuamente exclusivas

### Dados Disponiveis
- `commitsRaw[].author`, `.email`, `.date` para cada commit do colaborador
- `prsRaw[].author`, `.createdAt` para PRs
- `preComputedMetrics.commitsPerMonth` (ja agregado)
- `timeBlocks` (da Task 01 deste step)
- `ActivityPhaseSchema` em `models/contributor.ts:5-12`
- `FeatureSchema` em `models/project.ts:18-29`

## Escopo
- Propor modelo de timeline por colaborador.
- Definir campos e regras de preenchimento deterministico.
- Garantir que a timeline do colaborador coexista com a timeline do projeto.

## Fora De Escopo
- Nao consolidar relatorio final.
- Nao implementar no codigo ainda.

## Instrucoes De Execucao
1. Leia `packages/core/src/models/contributor.ts` para `ActivityPhaseSchema`, `ContributorProfileSchema`.
2. Leia `packages/pipeline/src/analysis/contributor.ts` para `buildContributorContext`.
3. Leia `packages/pipeline/src/prompts/contributor.ts` para o prompt do LLM.
4. Leia `packages/core/src/models/project.ts` para `DevelopmentPhaseSchema`, `FeatureSchema`.
5. Leia `packages/pipeline/src/collection/pre-metrics.ts` para `commitsPerMonth` e `commitsPerAuthor`.
6. Considere como integrar com os `timeBlocks` da Task 01.
7. Registre o modelo proposto na secao "Proposta".

## Criterios De Aceite
- A timeline individual deve coexistir com a timeline do projeto sem duplicar a verdade.
- Deve ser deterministicamente computavel (nao dependente de LLM para estrutura basica).
- Deve permitir analise paralela de diferentes periodos da vida do colaborador.

## Proposta de Timeline do Colaborador

### Modelo Proposto

```typescript
interface CollaboratorTimeline {
  canonicalUsername: string;
  displayName: string;
  emails: string[];
  githubLogins: string[];

  // Linha do tempo fundamental (deterministica)
  firstCommitDate: string;       // ISO date
  lastCommitDate: string;        // ISO date
  totalActiveDays: number;       // dias entre first e last
  totalActiveMonths: number;     // meses com pelo menos 1 commit

  // Comits por periodo (pre-computado)
  commitsByBlock: {              // alinhado com TimeBlocks do projeto
    blockId: string;
    commitCount: number;
    linesAdded: number;
    linesDeleted: number;
    filesTouched: number;
    primaryAreas: string[];      // areas mais alteradas no periodo
    typeDistribution: Record<string, number>;  // conventional commit types
  }[];

  // Fases de atividade (inferidas deterministicamente)
  activityPhases: CollaboratorPhase[];

  // Areas de expertise (pre-computado)
  areaTimeline: {
    area: string;
    firstTouched: string;        // ISO date
    lastTouched: string;         // ISO date
    totalCommits: number;
    intensityByBlock: Record<string, number>;  // blockId -> commits
  }[];

  // Metricas de intensidade
  intensity: {
    peakMonth: { month: string; commits: number };
    avgCommitsPerActiveMonth: number;
    consistencyScore: number;     // 0-1: meses ativos / meses desde firstCommit
  };
}

interface CollaboratorPhase {
  id: string;
  label: string;                 // ex: "Onboarding", "Core Development", "Maintenance"
  period: string;                // ex: "2024-Q1 to 2024-Q2"
  dateRange: {
    start: string;
    end: string;
  };
  commitCount: number;
  primaryContributionType: "feature" | "fix" | "refactor" | "review" | "docs";
  primaryAreas: string[];
  intensity: "high" | "medium" | "low";  // baseado em commits/mes
  overlapsWithBlocks: string[];  // timeBlock IDs que esta fase cobre
}
```

### Regras de Preenchimento Deterministico

#### 1. Datas Fundamentais
```
firstCommitDate = min(commits.map(c => c.date))
lastCommitDate = max(commits.map(c => c.date))
totalActiveDays = dias entre firstCommitDate e lastCommitDate
totalActiveMonths = unique(commits.map(c => c.date.slice(0, 7))).length
```

#### 2. Commits por Bloco
Para cada `TimeBlock` definido na Task 01:
```
commitsNoBloco = commits.filter(c => c.date >= block.start && c.date <= block.end)
commitsByBlock[blockId] = {
  commitCount: commitsNoBloco.length,
  linesAdded: sum(commitsNoBloco.map(c => c.insertions)),
  linesDeleted: sum(commitsNoBloco.map(c => c.deletions)),
  filesTouched: unique(commitsNoBloco.flatMap(c => c.fileList)).length,
  primaryAreas: topFilesByChangeCount(commitsNoBloco, 5),
  typeDistribution: parseConventionalCommits(commitsNoBloco)
}
```

#### 3. Deteccao de Fases (Algoritmo)
Usar deteccao de mudanca de regime (sem LLM):

```
1. Calcular commits/mes para cada mes do colaborador
2. Detectar "quebras" onde:
   - commits/mes cai > 70% por 2+ meses consecutivos (fim de fase)
   - areas de foco mudam significativamente
   - periodo de inatividade > 30 dias
3. Cada segmento entre quebras e uma fase
4. Nomear fases por heuristica:
   - 0-3 meses desde firstCommit: "Onboarding" (se commits < 10/mes)
   - Fase com maior commitCount: "Core Development"
   - Fase com > 60% fix commits: "Maintenance"
   - Fase com > 60% refactor commits: "Refactoring"
   - Ultima fase se inatividade > 60d: "Wind Down"
   - Senao: "Active Development"
```

#### 4. Areas de Expertise
Para cada area (diretorio top-level do projeto):
```
firstTouched = min(commits.filter(c => area in c.fileList).map(c => c.date))
lastTouched = max(...)
totalCommits = count(...)
intensityByBlock = agrupar por timeBlock
```

#### 5. Intensidade
```
peakMonth = argmax(commitsByMonth, por commitCount)
avgCommitsPerActiveMonth = totalCommits / totalActiveMonths
consistencyScore = totalActiveMonths / monthsSinceFirstCommit
  (onde monthsSinceFirstCommit = diff em meses entre first e last + 1)
```

### Relacao com Timeline do Projeto

- A timeline do projeto contem os `TimeBlocks` (particoes temporais) e `DevelopmentPhase` (fases interpretadas pelo LLM).
- A timeline do colaborador e **derivada** dos mesmos `commitsRaw`, portanto a fonte da verdade e unica.
- `commitsByBlock[]` no colaborador referencia os mesmos `blockId` da timeline do projeto, criando uma relacao N:1.
- Nao ha duplicacao: projeto define "quando" (blocos), colaborador define "quem fez o que em cada bloco".

### Como Integrar ao Pipeline

1. **Novo schema**: `CollaboratorTimelineSchema` em `packages/core/src/models/contributor.ts`
2. **Nova funcao**: `buildCollaboratorTimeline(commits, blocks): CollaboratorTimeline` em `packages/pipeline/src/collection/timeline.ts`
3. **State**: `collaboratorTimelines: Record<string, CollaboratorTimeline>` opcional em `ReviewerState`
4. **Graph**: Pre-computar timelines apos `partitionHistory` e antes de `fanOutContributors`
5. **profileContributor**: Enviar a timeline pre-computada como contexto adicional para o LLM (que pode enriquecer, mas nao precisa recriar do zero)
6. **Synthesis**: Usar timelines deterministicas para o relatorio, com decoracao LLM opcional
