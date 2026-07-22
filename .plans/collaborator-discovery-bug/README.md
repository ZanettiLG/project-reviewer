# Plano do Issue: collaborator-discovery-bug

## Introducao
Este plano define como executar a investigacao, correcao e evolucao do sistema para garantir que colaboradores sejam descobertos pelo historico completo de commits, e nao apenas por selecao restrita de perfis iniciais.

O objetivo e padronizar um pipeline tecnico coerente, paralelizavel e auditavel, com uma fonte da verdade viva em `ROADMAP.md`.

## Definicao Da Tarefa
O agente principal deve coordenar o trabalho em steps. Cada step contem tarefas independentes, paralelizaveis e executaveis por subagents em paralelo.

O fluxo deve:
1. Ler este `README.md` antes de qualquer execucao.
2. Ler `ROADMAP.md` antes de iniciar cada step.
3. Executar as tarefas do step em paralelo quando nao houver dependencia direta.
4. Consolidar os resultados no `ROADMAP.md` ao final de cada step.
5. Evitar sobreposicao de escopo entre subagents.

## Requisitos
- Descobrir todos os colaboradores a partir do historico completo de commits.
- Separar descoberta historica de priorizacao para analise profunda.
- Construir uma linha temporal do projeto e de cada colaborador.
- Analisar pontos tecnicos com apoio de documentacao oficial quando necessario.
- Avaliar fluxo de desenvolvimento, colaboracao, boas praticas e capacidade tecnica observada.
- Sintetizar os resultados em um relatorio unico, visual e consistente.

## Regras De Execucao
- Cada task deve ser autocontida e paralelizavel.
- Nenhum subagent deve reimplementar a mesma parte do problema que outro subagent.
- Se houver ambiguidade, registrar a duvida no `ROADMAP.md` em vez de assumir.
- O `ROADMAP.md` e a memoria viva do plano e deve ser atualizado continuamente.
- O agente principal deve tratar o roadmap como fonte da verdade para planejamento, implementacao e revisao.

## Estrutura Dos Steps
### 01_fundamentacao
Estabelece a base de dados e a normalizacao inicial para evitar perda de colaboradores ou commits.

### 02_linha_temporal
Cria a linha temporal particionada do projeto e a timeline individual de cada colaborador.

### 03_analise_tecnica
Valida hotspots tecnicos, boas praticas, seguranca e testes com apoio de documentacao oficial.

### 04_colaboracao_e_capacidade
Analisa fluxo de desenvolvimento, cooperacao entre pessoas e maturidade tecnica observada.

### 05_sintese_e_relatorio
Consolida tudo em um relatorio final unico, com score detalhado e markdown visual.

## Criterios De Aceite
- O bug de colaborador ausente deve estar resolvido de forma estrutural.
- O relatorio deve listar todos os colaboradores encontrados no historico.
- A analise profunda deve continuar seletiva, mas nunca excluir a descoberta basica.
- O plano deve suportar execucao paralela sem conflito entre subagents.
- O `ROADMAP.md` deve registrar estado, decisoes e proximos passos de forma clara.

## Como Os Subagents Devem Trabalhar
- Cada subagent recebe um unico arquivo de task dentro do step correspondente.
- O subagent deve ler o `README.md` e o `ROADMAP.md` antes de agir.
- O subagent deve devolver resultados objetivos, evidencias e um resumo do que atualizou.
- O subagent nao deve editar arquivos fora do escopo da sua task.

## Resultado Esperado
Ao final do plano, teremos um pipeline que:
- identifica corretamente todos os colaboradores do historico,
- organiza a historia do projeto em blocos temporais,
- valida tecnicamente os pontos relevantes,
- e produz um relatorio final util, consistente e auditavel.

## Criterios Avaliativos
### Regra De Ouro
Nao inferir falta de colaboracao apenas por ausencia de cross-commit, branch compartilhada ou outro sinal indireto isolado.

### Sinais Fortes De Colaboracao
- pull requests com revisao ou aprovacao,
- comentarios em PR ou issue,
- handoffs temporais claros,
- sobreposicao de areas com ownership compartilhado,
- commits coautorizados ou referenciados,
- historico que mostra continuidade entre blocos por diferentes pessoas.

### Quando O Sinal E Fraco
Se nao houver evidencias suficientes, o texto deve dizer apenas `evidencia insuficiente de colaboracao`, nunca `nao houve colaboracao`.

### Baseline Minimo Esperado Para Junior
Um colaborador junior deve conseguir demonstrar, de forma consistente:
- mudancas pequenas e bem delimitadas,
- codigo legivel e idiomatico,
- uso correto do tipo/sintaxe da linguagem,
- ausencia de gaps basicos de seguranca,
- testes para comportamento novo ou alterado,
- alinhamento com o padrao ja existente no projeto.

### Diferenciacao Acima Do Baseline
Acima do nivel junior, a avaliacao deve exigir evidencias de:
- maior autonomia e previsibilidade,
- impacto em multiplas areas,
- melhor manejo de risco,
- cuidado arquitetural,
- reducao de debito tecnico,
- colaboracao observavel e ownership de fluxo.

### O Que Deve Ter Baixo Peso
- estilo puramente cosmetico,
- opinioes subjetivas sem evidencia,
- inferencias fracas sobre pessoas,
- sinais isolados sem impacto real.
