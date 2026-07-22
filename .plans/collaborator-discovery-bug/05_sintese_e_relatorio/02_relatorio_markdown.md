# Task 02 - Relatorio Markdown

## Status
in_progress

## Objetivo
Definir o formato final do relatorio markdown com secoes claras, tabelas, scorecard visual e consistencia para receber dados estruturados do pipeline.

## Contexto
### Estado Atual
O markdown e gerado inline em `synthesis.ts:439-511` com concatenacao de strings. O formato atual (exemplo de `reviewer-output/DriveConnect-2026-05-13/DriveConnect-review.md`) tem estas secoes:

1. Titulo + metadados
2. Executive Summary
3. Project Overview (name, purpose, techStack, architecture)
4. Collaboration And History (Development Phases, Feature Timeline, Collaboration Episodes, Key Observations)
5. Collaborator Analysis (por pessoa: role, score, focus, collaboration, activity, features, commits, expertise, strengths, improvements)
6. Key Findings (severity + title + description)
7. Recommendations (priority + action + impact)
8. Risk Heatmap (area + score + contributors + findings)
9. Metrics (bloco ```json com aggregateMetrics)

### Problemas do Formato Atual
1. **Scorecard ausente**: Nao ha score consolidado, apenas metricas soltas em JSON
2. **Sem tabelas**: Dados tabulares (metricas, scores) sao JSON cru em vez de tabelas markdown
3. **Navegacao pobre**: Sem sumario/tabela de conteudo
4. **Sem badges visuais**: Severidade, scores e status sem indicacao visual (icones/badges)
5. **Dados temporais soltos**: Timeline e phases sao listas sem eixo cronologico visual
6. **Colaboracao superficial**: `collaborationPattern` e `workedWith` sem visualizacao de rede
7. **Heatmap sem formato tabular**: Risk heatmap e lista solta, sem formato de tabela
8. **Sem secao de "sobre o projeto"**: Origem dos dados, pipeline config, limitacoes conhecidas

## Escopo
- Definir template markdown completo com todas as secoes.
- Incluir scorecard, tabelas, badges, timeline visual.
- Garantir compatibilidade com o parser do frontend (packages/web/src/App.tsx).

## Fora De Escopo
- Nao implementar no codigo.
- Nao alterar schemas do report (feito na Task 01).

## Instrucoes De Execucao
1. Leia `packages/pipeline/src/analysis/synthesis.ts` linhas 439-511 — geracao atual de markdown.
2. Leia `reviewer-output/DriveConnect-2026-05-13/DriveConnect-review.md` — exemplo de relatorio real.
3. Leia `packages/web/src/App.tsx` linhas 110-129 — parser de markdown do frontend.
4. Leia os schemas em `packages/core/src/models/report.ts`.
5. Leia as propostas dos Steps 01-04 e da Task 01 deste step.
6. Registre o template na secao "Template do Relatorio".

## Criterios De Aceite
- O markdown deve ser facil de ler, consistente e pronto para receber dados estruturados.
- Deve funcionar com o parser existente do frontend (baseado em `startsWith` de `# `, `## `, `### `, `**`).
- Deve incluir o scorecard da Task 01.

## Template do Relatorio

```markdown
# {title} — Revisao de Codigo

**Repositorio**: {repository}
**Gerado em**: {generatedAt}
**Duracao da analise**: {analysisDurationSeconds}s
**Metodologia**: Pipeline LangGraph com analise deterministica + LLM
**Escopo**: Commits do historico completo + amostra analisada em profundidade

---

## Sumario

- [Resumo Executivo](#resumo-executivo)
- [Scorecard](#scorecard)
- [Projeto](#projeto)
- [Linha do Tempo](#linha-do-tempo)
- [Metricas](#metricas)
- [Colaboradores](#colaboradores)
- [Achados](#achados)
- [Recomendacoes](#recomendacoes)
- [Riscos por Area](#riscos-por-area)
- [Sobre a Analise](#sobre-a-analise)

---

## Resumo Executivo

{executiveSummary}

---

## Scorecard

### Projeto — Score Geral: **{projectScorecard.overall}/100**

| Dimensao | Score | Classificacao |
|---|---|---|
| Qualidade Tecnica | {d.technical_quality}/100 | 🟢 Saudavel / 🟡 Atencao / 🟠 Critico / 🔴 Ruim |
| Testes e Confiabilidade | {d.testing_reliability}/100 | ... |
| Seguranca e Robustez | {d.security_robustness}/100 | ... |
| Arquitetura e Manutenibilidade | {d.architecture}/100 | ... |
| Fluxo de Desenvolvimento | {d.development_flow}/100 | ... |
| Colaboracao e Bus Factor | {d.collaboration}/100 | ... |

### Colaboradores

| Colaborador | Score Geral | Qualidade | Consistencia | Abrangencia | Colaboracao | Longevidade | Testes |
|---|---|---|---|---|---|---|---|
| {username} | {overall} | {code_quality} | {consistency} | {breadth} | {collab} | {longevity} | {tests} |

Legenda: 🟢 80-100 | 🟡 60-79 | 🟠 40-59 | 🔴 0-39

---

## Projeto

**Nome**: {projectOverview.name}
**Proposito**: {projectOverview.purpose}
**Stack**: {techStack}
**Arquitetura**: {architecturePattern}
**Estatisticas do Repositorio**:
- Primeiro commit: {repoStats.firstCommitDate}
- Ultimo commit: {repoStats.lastCommitDate}
- Total de commits no historico: {aggregateMetrics.totalCommitsInHistory}
- Total de contribuidores unicos: {totalUniqueContributors}

{projectOverview.collaborationSummary}

---

## Linha do Tempo

### Fases de Desenvolvimento

| Fase | Periodo | Descricao | Principais Contribuidores |
|---|---|---|---|
| {phase} | {period} | {summary} | {keyContributors} |

### Timeline de Funcionalidades

| Funcionalidade | Periodo | Impacto | Contribuidores |
|---|---|---|---|
| {feature} | {period} | {impact} | {keyContributors} |

### Episodios de Colaboracao

| Titulo | Periodo | Contribuidores | Areas |
|---|---|---|---|
| {title} | {period} | {contributors} | {areas} |

{episode.summary}

### Observacoes

{keyObservations}

---

## Metricas

### Visao Geral

| Metrica | Valor | Fonte |
|---|---|---|
| Contribuicoes analisadas | {totalContributionsAnalyzed} | Amostra |
| Media de arquivos/commit | {avgFilesPerCommit} | Amostra |
| Media de linhas/commit | {avgLinesPerCommit} | Amostra |
| Media de tempo p/ merge (PR) | {avgPrTimeToMergeHours}h | Historico |
| Taxa de testes (historico) | {historyTestCommitRatio}% | Historico |
| Taxa de testes (amostra) | {analyzedContributionTestRatio}% | Amostra |
| Percentual com agente | {agentAssistedPercent}% | Amostra |

### Distribuicao de Qualidade (Amostra)

| Qualidade | Quantidade |
|---|---|
| Excelente | {count} |
| Boa | {count} |
| Adequada | {count} |
| Ruim | {count} |

### Distribuicao de Risco (Amostra)

| Risco | Quantidade |
|---|---|
| Critico | {count} |
| Alto | {count} |
| Medio | {count} |
| Baixo | {count} |

### Top Areas com Maior Churn

| Area | Score de Churn |
|---|---|
| {area} | {churnScore} |

### Top Contribuidores por Qualidade

| Contribuidor | Score |
|---|---|
| {username} | {score} |

### Velocidade (Commits por Mes)

| Mes | Commits | Linhas Alteradas |
|---|---|---|
| {period} | {commitCount} | {linesChanged} |

> Nota: Metricas prefixadas com "Historico" usam todo o historico de commits.
> Metricas sem prefixo usam apenas a amostra analisada em profundidade.

---

## Colaboradores

### {username}

**Funcao**: {role} | **Score**: {score}/100 | **Padrao**: {collaborationPattern}

| Aspecto | Detalhe |
|---|---|
| Areas de especialidade | {expertiseAreas} |
| Forcas | {strengths} |
| Areas de melhoria | {improvements} |
| Colabora com | {workedWith} |
| Hotspots compartilhados | {sharedHotspots} |

**Foco principal**: {highlights}

**Atividade**: {activitySummary}

**Funcionalidades entregues**:
- {deliveredFeatures}

**Commits chave**:
- `{sha}` - {message}

**Scorecard Individual**:

| Dimensao | Score | Classificacao |
|---|---|---|
| Qualidade de codigo | {code_quality}/100 | 🟢/🟡/🟠/🔴 |
| Consistencia | {consistency}/100 | ... |
| Abrangencia vs profundidade | {breadth_depth}/100 | ... |
| Colaboracao | {collaboration}/100 | ... |
| Longevidade | {longevity}/100 | ... |
| Consciencia de testes | {test_awareness}/100 | ... |

---

## Achados

### [{severity}] {category}: {title}

{description}

**Evidencias**:
{evidence}

**Cross-reference**: {crossReference}

---

## Recomendacoes

### {priority}: {action}

**Por que**: {rationale}
**Impacto esperado**: {expectedImpact}

---

## Riscos por Area

| Area | Score de Risco | Principais Contribuidores | Principais Achados |
|---|---|---|---|
| {area} | {riskScore}/100 | {topContributors} | {topFindings} |

---

## Sobre a Analise

Esta analise foi gerada pelo **Reviewer Pipeline**, um sistema automatizado de revisao de codebase que combina:

- **Analise deterministica**: Metricas computadas por codigo TypeScript (commits, churn, cobertura de areas, ownership, handoffs, etc.)
- **Analise via LLM**: Avaliacao qualitativa de qualidade, risco, seguranca, arquitetura e colaboracao
- **LLM**: {modelInfo}
- **Pipeline**: LangGraph com {totalStages} estagios e {totalFanOut} workers paralelos
- **Duracao total**: {analysisDurationSeconds}s

### Limitacoes

- {limitations}

### Dados Fonte

- Git log completo ({commitCount} commits)
- GitHub API ({prCount} PRs, {issueCount} issues)
- Arquivos de configuracao do repositorio
```

### Notas de Implementacao

1. **Parser do frontend** (`web/src/App.tsx:110-129`): O parser atual so reconhece `# `, `## `, `### ` e `**`. Tabelas markdown (com `|`) nao sao parseadas — serao exibidas como texto puro. Para suportar tabelas, o frontend precisa ser atualizado com `react-markdown` ou parser similar.

2. **Badges**: Usar `🟢🟡🟠🔴` para scores, que sao caracteres Unicode e passam pelo parser atual.

3. **Sumario**: Links âncora (`#secao`) funcionam em visualizadores markdown padrao, mas nao no parser atual do frontend — sao via para quando o relatorio for lido fora do frontend.

4. **Scorecard em tabela**: Tabelas markdown sao ideais para o scorecard. Se o frontend nao suportar tabelas, considerar formato alternativo com linhas de `**Dimensao**: Score (Classificacao)`.

5. **JSON bloco**: Manter o bloco ```json ao final para compatibilidade com ferramentas que precisam dos dados brutos.

### Migracao do Codigo Atual

Para implementar este template, `synthesis.ts:439-511` precisa ser refatorado de:

```typescript
const finalReportMd = [`# ${title}`, ...].join("\n\n");
```

Para:

```typescript
import { renderReportTemplate } from "./report-template";
const finalReportMd = renderReportTemplate(normalizedReport, state);
```

Onde `renderReportTemplate` e uma funcao pura que recebe o `ReportSchema` normalizado e retorna o markdown completo. Isso:
- Separa a geracao de markdown da logica de negocio
- Torna o template testavel independentemente
- Permite mudar o formato sem alterar o pipeline
