# Task 01 - Hotspots Com Documentacao

## Status
in_progress

## Objetivo
Definir como selecionar pontos tecnicos de interesse (hotspots) e validar boas praticas com documentacao oficial.

## Contexto
O pipeline atual tem analise tecnica superficial e majoritariamente via LLM. Veja o estado atual:

### Estado Atual da Analise Tecnica

| Aspecto | Como Funciona | Problema |
|---|---|---|
| **Hotspots (churn)** | `pre-metrics.ts:57-77` — `fileChurn[]` ordenado por frequencia de alteracao | So mede frequencia, sem ponderacao por complexidade ou criticidade |
| **Churn por contribuicao** | `dispatch.ts:36` — `churnScore: 0` | **Hardcoded**, nunca computado |
| **Complexidade** | `dispatch.ts:37` — `complexityDelta: 0` | **Hardcoded**, nunca computado |
| **Arquitetura** | LLM infere `architecturePattern` do diretorio (`project.ts:12`) | 100% LLM, sem metricas de acoplamento/coesao |
| **Boas praticas** | LLM avalia `codeQuality` por contribuicao (`contribution.ts`) | Subjetivo, sem ferramentas estaticas |
| **Docs oficiais** | Nao existe referencia a documentacao oficial no pipeline | Nenhuma validacao contra documentacao de frameworks/libs |

### Dados Disponiveis
- `fileChurn[]` em `preComputedMetrics` — arquivos ordenados por # de mudancas
- `commitsRaw[].diff` — diff textual de cada commit
- `commitsRaw[].fileList` — arquivos tocados
- `preComputedMetrics.typeDistribution` — tipos conventional commit
- `ProjectProfileSchema.architecturePattern` — inferido pelo LLM
- `package.json`, `tsconfig.json`, e outros configs — stack tecnologica

## Escopo
- Definir criterios para selecao de hotspots (arquivos/areas que merecem analise profunda).
- Definir como validar boas praticas com documentacao oficial.
- Propor estrategia de analise arquitetural deterministica.

## Fora De Escopo
- Nao implementar no codigo.
- Nao executar analise de seguranca/testes (Task 02).

## Instrucoes De Execucao
1. Leia `packages/pipeline/src/collection/pre-metrics.ts` — `fileChurn` e `typeDistribution`.
2. Leia `packages/pipeline/src/analysis/dispatch.ts` — `churnScore` e `complexityDelta` hardcoded.
3. Leia `packages/pipeline/src/prompts/contribution.ts` — como LLM avalia qualidade tecnica.
4. Leia `packages/core/src/models/contribution.ts` — schemas de metrica tecnica.
5. Leia `packages/pipeline/src/analysis/synthesis.ts` — como findings tecnicos sao montados.
6. Proponha a politica de analise tecnica e registre na secao "Proposta".

## Criterios De Aceite
- Cada finding tecnico deve poder ser justificado por codigo e, quando aplicavel, por documentacao oficial.
- A selecao de hotspots deve ser deterministica (nao LLM).
- Deve ser reutilizavel em varios repositorios.

## Proposta de Analise Tecnica

### 1. Selecao de Hotspots (Deterministica)

#### Criterios Compostos
Hotspots devem ser selecionados por um score composto (0-100):

```
hotspotScore = (churnWeight * 0.4) + (criticalityWeight * 0.3) + (complexityWeight * 0.2) + (dependencyWeight * 0.1)
```

Onde:

- **churnWeight** (0-100): Percentual do arquivo no total de mudancas.
  - `churnWeight = (file.changes / maxFile.changes) * 100`

- **criticalityWeight** (0-100): Se o arquivo esta em area critica.
  - Areas criticas: `auth/`, `security/`, `core/`, `api/`, `db/`, `payment/`, `infra/`, `config/`
  - `criticalityWeight = matchCriticalPattern(file.path) ? 80 : 20` (base)

- **complexityWeight** (0-100): Estimado pelo tamanho medio do diff.
  - `complexityWeight = min(avgDiffSize / 100, 1) * 100`
  - Onde `avgDiffSize = avg(file.diffs.map(d => d.insertions + d.deletions))`

- **dependencyWeight** (0-100): Quantos outros arquivos dependem dele.
  - Estimado heuristicamente: arquivos em `src/lib/`, `src/utils/`, `src/types/` tem mais dependentes
  - `dependencyWeight = isSharedModule(file.path) ? 70 : 30`

#### Thresholds
| Score | Classificacao | Acao |
|---|---|---|
| 70-100 | Hotspot critico | Analise obrigatoria com documentacao |
| 40-69 | Hotspot moderado | Amostragem para analise |
| 0-39 | Baixa prioridade | Ignorar ou analise superficial |

### 2. Analise com Documentacao Oficial

#### Estrategia
Para cada hotspot classificado como critico ou moderado, o LLM deve receber instrucao explicita para:

1. **Identificar a tecnologia relevante** no arquivo (framework, biblioteca, padrao)
2. **Buscar documentacao oficial** da tecnologia (via Context7 ou referencia explicita no prompt)
3. **Comparar implementacao vs documentacao**: O codigo segue as boas praticas recomendadas?
4. **Registrar evidencia**: Citar secao especifica da documentacao + linha do codigo

#### Prompt Enhancement
Adicionar ao prompt de `contribution.ts`:

```
Para cada hotspot identificado, valide contra documentacao oficial:
- Se o arquivo usa {framework}, a implementacao segue as recomendacoes oficiais?
- Existem anti-patterns conhecidos documentados para este cenario?
- A versao da biblioteca e atual? Existem CVEs conhecidas?

Formato de evidencia:
- Documentacao: {URL ou referencia}
- Secao: {secao relevante}
- Codigo: {arquivo:linha}
- Conformidade: {conforme / parcial / divergente}
- Nota: {explicacao}
```

### 3. Analise Arquitetural Deterministica

#### Metricas Propostas

| Metrica | Algoritmo | Fonte |
|---|---|---|
| **Acoplamento** | # de imports unicos por modulo | `grep -r "import.*from" src/` |
| **Tamanho medio** | Linhas por modulo | `wc -l` |
| **Razao teste/codigo** | `testFiles / (testFiles + sourceFiles)` | `isTestFile()` |
| **Ciclos** | Import circular detection | Analise de grafo de dependencias |
| **Camadas** | Se `src/` segue {api, core, data, ui} | Heuristica de diretorio |
| **Divergencia de padrao** | Arquivos que nao seguem o padrao dominante | Deteccao de outliers |

#### Implementacao
Novo modulo `packages/pipeline/src/collection/architecture.ts`:

```typescript
interface ArchitectureMetrics {
  couplingScore: number;        // 0-100 (baixo = melhor)
  layerViolations: number;      // violacoes de camada
  circularDeps: string[];       // modulos com dependencia circular
  moduleSize: {                 // distribuicao de tamanho
    avg: number;
    median: number;
    outliers: string[];         // modulos muito grandes ou pequenos
  };
  testRatio: number;
  architecturePattern: string;  // inferido deterministicamente
}

function analyzeArchitecture(commitsRaw, config): ArchitectureMetrics
```

### 4. Integracao com o Pipeline

1. **Novo modulo**: `packages/pipeline/src/collection/architecture.ts`
   - `computeHotspotScore(fileChurn, commitsRaw): Hotspot[]`
   - `analyzeArchitecture(commitsRaw, config): ArchitectureMetrics`
2. **State**: Adicionar `hotspots: Hotspot[]` e `architectureMetrics: ArchitectureMetrics` ao `ReviewerState`
3. **Graph**: Novo node `computeTechnicalMetrics` entre `collectData` e `analyzeProject`
4. **Prompts**: Incluir hotspots e metricas arquiteturais no contexto do LLM:
   - `contribution.ts`: Adicionar secao de documentacao oficial
   - `synthesis.ts`: Incluir evidencias de documentacao nos findings
5. **Report**: `ArchitectureMetrics` no report schema
