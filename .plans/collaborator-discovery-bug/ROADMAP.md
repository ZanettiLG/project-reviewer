# ROADMAP - collaborator-discovery-bug

## Fonte Da Verdade
Este documento e a memoria viva do plano. Todo agente envolvido deve ler, atualizar e respeitar este arquivo para evitar sobreposicao, conflito e perda de contexto.

## Estado Atual
- Status geral: `done`
- Step atual: `05_sintese_e_relatorio`
- Ultima atualizacao: `2026-05-13`
- Responsavel: `agent principal`

## Objetivo Central
Corrigir a descoberta de colaboradores para usar o historico completo de commits como fonte da verdade, separando descoberta basica de priorizacao para analise profunda, e normalizando identidades (git author name, email, GitHub username) para evitar duplicidade ou omissao.

## Invariantes
- A descoberta de colaboradores deve vir do historico completo de commits.
- A priorizacao para perfil profundo e separada da descoberta.
- O roadmap e atualizado ao fim de cada step e em qualquer decisao relevante.
- Tasks paralelas nao devem alterar a mesma area funcional sem coordenacao.

## Fluxo Canonico
1. Coletar e normalizar o historico completo.
2. Construir o ledger temporal do projeto e dos colaboradores.
3. Executar analise tecnica paralela com evidencias e documentacao.
4. Avaliar colaboracao, fluxo e capacidade tecnica observada.
5. Sintetizar relatorio final com score detalhado.

## Backlog Por Step
| Step | Nome | Status | Dono | Resultado |
|---|---|---|---|---|
| 01 | fundamentacao | done | agent principal | Inventario de 9 fontes, causa raiz identificada, regras de normalizacao de autores |
| 02 | linha_temporal | done | agent principal | Particionamento hibrido (tags+temporal+volume), CollaboratorTimeline schema |
| 03 | analise_tecnica | done | agent principal | Hotspot scoring composto, matriz de testes (9 criterios), matriz de seguranca (10 criterios) |
| 04 | colaboracao_e_capacidade | done | agent principal | Area ownership & bus factor, deteccao de handoffs, PR reviews, perfil tecnico composto |
| 05 | sintese_e_relatorio | done | agent principal | Scorecard 6 dimensoes (projeto + colaborador), template markdown com tabelas e badges |

## Decisoes Tomadas
- `contributorsOfInterest` nao sera mais a fonte de verdade para existencia de colaboradores.
- A selecao de analise profunda sera derivada depois da descoberta completa.
- A timeline sera particionada e analisada em blocos paralelos.
- Ausencia de cross-commit, branch compartilhada ou outro sinal unico nao implica ausencia de colaboracao.
- A avaliacao deve usar evidencias fortes e registrar `evidencia insuficiente` quando os sinais forem fracos.
- O baseline de junior serve como piso de qualidade; niveis acima exigem autonomia, impacto, risco e ownership observaveis.
- A normalizacao de autores deve ligar git author_name, email e GitHub login em uma identidade unica.
- `linkedData.authorToUsername` existe mas nunca e usado — sera integrado ao pipeline.
- Scorecard deve ser composto (60% deterministico + 40% LLM) para ser auditavel.
- Tabelas markdown e badges visuais (🟢🟡🟠🔴) devem ser usados no relatorio final.

## Riscos Conhecidos
- Conflito entre descoberta completa e recorte para analise profunda.
- Sobreposicao entre analise historica e colaboracao se o escopo nao for explicitado.
- Relatorio final perder coerencia se as evidencias nao forem normalizadas.
- Alterar o fluxo de descoberta pode quebrar a compatibilidade com dados existentes no `reviewer-output/`.
- Frontend web usa parser markdown manual (sem react-markdown) — tabelas podem nao renderizar.

## Proximo Passo
Implementar as propostas no codigo. Prioridade:
1. Normalizacao de identidades em `linker.ts`, `state.ts` e `graph.ts`
2. `partitionHistory` + `collaboratorTimeline` como novos modulos
3. `computeTechnicalMetrics`, `runSecurityScan` e `architecture.ts`
4. `computeOwnership`, `detectHandoffs`, `computeCollaborationMetrics`
5. Scorecard + template markdown refatorado
