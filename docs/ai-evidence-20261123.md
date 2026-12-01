# Relatórios com evidência explícita — 23/11/2026

Corrigida a preparação dos relatórios de partida e perfil: ADR, KAST, rating, HS e accuracy ausentes conservam `null`; zeros registados são incluídos nas médias. Ratings por mapa usam apenas os registos disponíveis, sem dividir pela quantidade de partidas sem rating.

O fallback já não classifica um rating ausente como `0.00`/`Off-game`. O resumo distingue métrica indisponível de zero real. Foi removida a interpretação errada de `tradeDeaths` como mortes não trocadas. HS não é apresentado como precisão da primeira bala. O mapa mais frequente é descrito como mais jogado, sem concluir que é o melhor mapa.

A interpretação de perfil por provider requer dez partidas com ADR, KAST e rating disponíveis. Abaixo disso devolve um resumo factual com a contagem até dez, sem chamada ao modelo. Este gate de disponibilidade não certifica a validade das métricas. O contexto de perfil inclui `analyzedMatches` e contagens separadas de amostra por métrica.

Os resumos de eventos e rondas excluem team kills, suicídios e lados desconhecidos dos créditos de kill; as mortes continuam visíveis. Logs com índices a começar em zero são convertidos como conjunto, evitando juntar as rondas zero e um.

Caches de ambos os relatórios passam a v3 para não servir textos produzidos com as regras anteriores. A autorização do proprietário mantém-se.

Validação: 113 testes passaram e TypeScript passou. Casos de regressão cobrem null versus zero, médias, rating ausente, team kills, suicídios, rondas com base zero, mapa mais jogado e perfil com 12 partidas indexadas mas apenas quatro com métricas. Nenhum dado real foi enviado a Gemini/Ollama nesta alteração; os testes não usam providers externos.

Limites: os textos gerados continuam estimativas, não há classificador de cheats calibrado nem validação humana de todas as conclusões. Os limiares do fallback e os rótulos de estilo continuam heurísticos. A documentação de revisão de duelos contém definições históricas que precisam de ser conciliadas com as versões posteriores do parser antes de alegar equivalência com outros serviços.

## Continuação: cronologia, evidência e apresentação

Corrigida a janela: as 40 partidas são agora ordenadas na base pela data da partida, com desempate por identificador, antes do limite. Relações sem partida são excluídas. Uma falha da consulta interrompe o relatório, sem substituir a amostra por um conjunto vazio. A sintaxe de ordenação por relação segue a documentação oficial do PostgREST: https://docs.postgrest.org/en/v13/references/api/resource_embedding.html#top-level-ordering.

O gate de dez partidas exige agora auditoria v1, ADR/KAST consistentes, contadores de dano reconciliados e valores publicados de ADR/KAST iguais aos valores da evidência do jogador. Rating tem de estar disponível. Métricas centrais sem essa evidência ficam ausentes no contexto da IA. Isto confirma concordância com a auditoria guardada, não precisão independente ou a fórmula do rating.

A resposta de perfil inclui `dataQuality`: amostra indexada, amostra com verificações consistentes, período, limiar e cobertura por métrica. O painel do perfil apresenta estes dados após gerar o relatório, com detalhes expansíveis e componentes Astryx. As contagens de métricas avançadas representam disponibilidade, não validação dessas métricas. Não existe uma nova rota pública para o relatório.

Cache de perfil passa a v4, incluindo o contexto completo da amostra; o cache da partida inclui também o contexto da partida e eventos, evitando conservar texto após alteração da timeline sem alteração das médias.

Verificação real apenas de leitura: a ordem PostgREST coincidiu integralmente com SQL independente nas contas Wxrst e if. Na janela atual, 40/40 e 14/14 partidas, respetivamente, cumprem o gate. Não foram enviados dados a um provider de IA nesta verificação.

Validação desta continuação: 117 testes passaram, TypeScript e build aprovados; Astryx doctor executado sobre o build. Continua o aviso de bundle Astryx superior a 500 kB. A apresentação nova teve verificação por renderização estática; não se simulou um relatório autenticado num browser nesta alteração.
