# Task 02 - Testes E Seguranca

## Status
in_progress

## Objetivo
Estabelecer criterios deterministicos e via LLM para avaliar cobertura de testes, riscos de seguranca e boas praticas, produzindo uma matriz reutilizavel.

## Contexto
### Estado Atual de Testes

| Aspecto | Como Funciona | Problema |
|---|---|---|
| **Detecao de arquivos de teste** | `dispatch.ts:19` — regex `/\.(test\|spec)\.[jt]sx?$/` ou `__tests__/` ou `/tests/` | Funciona, mas so cobre JS/TS |
| **testLinesAdded/Deleted** | `dispatch.ts:30-32` — **hardcoded para 0** | Nunca computado do diff |
| **Test ratio** | `synthesis.ts:113-118` — razao de commits que tocam tests | Medida agregada, sem % de cobertura real |
| **testingQuality** | LLM avalia por contribuicao (`contribution.ts:16-20`) | Subjetivo, sem metricas objetivas |
| **Cobertura** | Nao existe integracao com ferramentas de cobertura | Sem % real, sem linhas nao testadas |
| **Test patterns config** | `config.ts:365-377` — padroes para JS/TS, Python, Go, Rust | Existe mas nunca usado alem de JS/TS |

### Estado Atual de Seguranca

| Aspecto | Como Funciona | Problema |
|---|---|---|
| **Classificacao por keyword** | `classifier.ts:12` — "security", "vuln", "cve", "xss", "csrf", "injection", "auth" | Apenas heuristico, sem verificacao real |
| **Sensitive file patterns** | `config.ts:330-334` — auth, secret, token, password, .env, config, docker, k8s | Detecta arquivos sensiveis mas nao analisa conteudo |
| **securityImplications** | LLM avalia por contribuicao (`contribution.ts:30`) | Subjetivo, sem CVE lookup ou SAST |
| **Dependencias** | Nao existe analise de dependencias | Nenhum Snyk/OSV/Dependabot |
| **Secrets detection** | Nao existe | Nenhum scanning de credenciais no codigo |

## Escopo
- Definir matriz de avaliacao de testes (cobertura, qualidade, tipos).
- Definir matriz de avaliacao de seguranca (analise estatica, dependencias, secrets).
- Produzir template reutilizavel para qualquer repositorio.

## Fora De Escopo
- Nao escrever o relatorio final.
- Nao implementar no codigo.

## Instrucoes De Execucao
1. Leia `packages/pipeline/src/analysis/dispatch.ts` — `isTestFile()`, `testLinesAdded`, `churnScore`, `complexityDelta`.
2. Leia `packages/pipeline/src/collection/classifier.ts` — scoring de commits por seguranca.
3. Leia `packages/core/src/config.ts` linhas 282-377 — pesos, keywords, sensitive patterns, test patterns.
4. Leia `packages/pipeline/src/prompts/contribution.ts` — como LLM avalia testingQuality e securityImplications.
5. Leia `packages/core/src/models/contribution.ts` — schemas de metrica.
6. Leia `packages/core/src/models/report.ts` — finding categories e severities.
7. Produza a matriz na secao "Matriz de Avaliacao".

## Criterios De Aceite
- A matriz precisa ser reutilizavel em varios repositorios, nao apenas neste caso.
- Deve separar avaliacao deterministica (codigo) de avaliacao qualitativa (LLM).
- Cada celula deve ter: criterio, metodo, severidade, peso, evidencia esperada.

## Matriz de Avaliacao

### Matriz de Testes

| # | Criterio | Metodo | Severidade | Peso | Evidencia Esperada | Automatizavel? |
|---|---|---|---|---|---|---|
| T1 | Existe estrutura de testes? | Deteccao de `test/`, `__tests__/`, `*.test.*` | alta | 20 | `testDirExists = true/false` | Sim |
| T2 | Proporcao de arquivos de teste | `testFiles / (testFiles + srcFiles)` | alta | 15 | `testFileRatio = 0.0-1.0` | Sim |
| T3 | Commits com test ratio | `commitsTouchingTests / totalCommits` | media | 10 | `testCommitRatio = 0.0-1.0` | Sim |
| T4 | Linhas de teste por commit | Parse do diff para extrair `testLinesAdded`/`testLinesDeleted` (CORRIGIR hardcoded=0) | alta | 15 | `avgTestLinesPerCommit = N` | Sim |
| T5 | Cobertura por area | Mapear quais areas do projeto tem arquivos de teste correspondentes | alta | 15 | `areaCoverage = { "auth": true, "core": false }` | Sim |
| T6 | Qualidade dos testes (LLM) | LLM avalia: setup adequado? testa edge cases? mocks bem usados? | media | 10 | `testingQuality = well_tested/adequate/insufficient/none` | Nao |
| T7 | Testes de integracao vs unitarios | Deteccao de padroes: `describe('integration', ...)` ou `it('should ...', ...)` | baixa | 5 | `integrationTestRatio = 0.0-1.0` | Parcial |
| T8 | Cobertura de conventional commit `test:` | `typeDistribution.test / totalCommits` | baixa | 5 | `testCommitPrefixRatio = 0.0-1.0` | Sim |
| T9 | Testes em hotspots | Para cada hotspot (Task 01), existe teste correspondente? | alta | 5 | `hotspotTestCoverage = [{ area, hasTests: bool }]` | Sim |

### Matriz de Seguranca

| # | Criterio | Metodo | Severidade | Peso | Evidencia Esperada | Automatizavel? |
|---|---|---|---|---|---|---|
| S1 | Dependencias com CVEs | Listar dependencias de `package.json` e verificar contra DB | critica | 25 | `cveList = [{ pkg, cve, severity }]` | Sim (via OSV) |
| S2 | Secrets no codigo | Padroes de regex para API keys, tokens, senhas em diff | critica | 20 | `secretsFound = [{ file, line, type }]` | Sim |
| S3 | Arquivos sensiveis alterados | Deteccao de `sensitivePatterns` nos fileList do commit | alta | 15 | `sensitiveFilesChanged = N` | Sim |
| S4 | Validacao de input | LLM avalia: parametros validados? SQL injection? XSS? | alta | 10 | `securityImplications = none/low/medium/high` | Nao |
| S5 | Autenticacao/Autorizacao | LLM avalia: auth checks presentes? permissoes corretas? | alta | 10 | `authAnalysis = { hasAuth: bool, gaps: [] }` | Nao |
| S6 | Tratamento de erro seguro | LLM avalia: erros expoem detalhes internos? stack traces? | media | 5 | `errorHandling = secure/insecure/unknown` | Nao |
| S7 | Dependencias desatualizadas | Comparar versoes em `package.json` com latest | media | 5 | `outdatedDeps = [{ pkg, current, latest }]` | Sim |
| S8 | Configuracoes inseguras | Deteccao de CORS aberto, debug habilitado, HTTPS desabilitado | alta | 5 | `insecureConfigs = [{ file, config, issue }]` | Parcial |
| S9 | Commit messages com security keywords | `classifier.ts:12` — scoring de commits com "security", "vuln", "cve" | baixa | 3 | `securityKeywordHits = N` | Sim |
| S10 | Permissoes de arquivos/diretorios | Dockerfile/k8s configs rodando como root? volumes world-writable? | media | 2 | `infraSecurityIssues = [{ file, issue }]` | Parcial |

### Regras de Pontuacao Composta

```
testScore = sum(T1..T9 weight[i] * score[i]) / sum(weights)
  onde score[i] = 0.0 a 1.0 normalizado

securityScore = sum(S1..S10 weight[i] * score[i]) / sum(weights)
  onde score[i] = 0.0 a 1.0 normalizado

techDebtScore = (1 - testScore) * 0.5 + (1 - securityScore) * 0.5
```

### Thresholds de Interpretacao

| Score | Classificacao | Acao |
|---|---|---|
| 0.8-1.0 | Saudavel | Nenhuma acao necessaria |
| 0.5-0.79 | Atencao | Listar como observacao no relatorio |
| 0.2-0.49 | Critico | Finding de alta severidade com recomendacao |
| 0-0.19 | Ruim | Finding critico com acao imediata |

### Template Reutilizavel

A matriz acima pode ser aplicada a qualquer repositorio com estas adaptacoes:

1. **Linguagem**: Padroes de teste em `config.ts:365-377` ja cobrem JS/TS, Python, Go, Rust — expandir conforme needed
2. **Framework**: Deteccao automatica via `package.json`, `Cargo.toml`, `requirements.txt`
3. **CVE DB**: Usar OSV.dev API (open source) ou GitHub Advisory DB
4. **Secrets**: Usar `gitleaks` ou regex patterns de `truffleHog` como referencia

### Integracao com o Pipeline

1. **Corrigir hardcoded zeros** em `dispatch.ts:30-37`:
   - `testLinesAdded` = linhas em arquivos `.test.*` ou `__tests__/` no diff
   - `testLinesDeleted` = linhas deletadas em arquivos de teste no diff
   - `churnScore` = `fileChurn.find(f => commit.fileList.includes(f.path))?.changes ?? 0`
   - `complexityDelta` = estimado por `(insertions + deletions) / filesChanged`

2. **Novo modulo**: `packages/pipeline/src/collection/security.ts`
   - `scanDependencies(packageJson): CveFinding[]`
   - `scanSecrets(commitsRaw): SecretFinding[]`
   - `computeSecurityScore(findings): number`

3. **State**: Adicionar `testMetrics: TestMetrics` e `securityFindings: SecurityFinding[]` ao `ReviewerState`

4. **Graph**: Novo node `runSecurityScan` entre `collectData` e `analyzeProject`

5. **Prompts**: Incluir `testMetrics` e `securityFindings` no contexto do LLM para enriquecimento qualitativo
