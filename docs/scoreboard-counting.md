# Definição das contagens e auditoria da evidência

## Definição do Rated.gg

- **Kills:** eliminações de adversários em eventos de jogo válidos.
- **Team kills:** eliminações de colegas; são apresentadas separadamente e não
  dão kills, headshot kills, entry kills ou multi-kills ao atacante.
- **Deaths:** mortes do jogador, incluindo team kills, suicídios e mortes pelo mapa.
  O âmbito é o jogo válido; uma morte anterior ao anúncio de início não se torna
  competitiva só porque a flag de warmup já está desligada.
- **HS%:** headshot kills adversárias divididas pelas kills adversárias. Na fórmula
  atual, zero kills produz zero; não é uma avaliação de qualidade do jogador.
- **K/D:** usa kills adversárias e todas as mortes. Mantém-se a convenção existente
  do parser para zero mortes, sem alterar esta regra durante uma auditoria.
- **3K, 4K e 5K:** contagens por ronda, apenas com eliminações adversárias. As rondas
  têm de ser reconciliadas; não basta agrupar eventos entre dois ticks arbitrários.
- **Rating e restantes scores:** continuam experimentais. A fórmula atual depende
  de kills por ronda e não deve receber team kills como kills adversárias.

Uma flag ausente de equipa ou warmup não prova que o evento é válido. As verificações
marcam evidência desconhecida em vez de inventarem uma equipa. A classificação de
eventos não substitui a validação de rondas reiniciadas, substituições de bots ou
eventos depois do final.

## Fontes confrontadas

1. Snapshot dos valores efetivamente guardados em `player_match_stats`.
2. Nova extração com a versão do código do parser identificada por SHA-256.
3. Eventos brutos com os lados de atacante e vítima pedidos explicitamente.
4. Contadores da própria demo, lidos em ticks de fim de ronda e depois das últimas
   mortes disponíveis: `CCSPlayerController_ActionTrackingServices.m_iKills`,
   `m_iDeaths` e `m_iHeadShotKills`.

Os nomes completos dos campos, ticks e valores brutos ficam no relatório de cada
partida. Um valor ausente não é convertido em zero. A igualdade de três contagens
é evidência de reconciliação dessas contagens, não um certificado de todas as
métricas nem uma revisão manual do scoreboard visual.

## Origem dos valores guardados

O caminho atual de importação é `parseDemo` → `saveMatch` →
`player_match_stats`. O gravador copia kills, deaths, headshots, K/D, HS%, rating
e multi-kills calculados pelo parser.

No histórico do código, a revisão `cbb3e59` pedia `player_death` sem os campos
adicionais de equipa. O teste de atribuição admitia uma kill quando a equipa da
vítima era desconhecida (`0`). Esse caminho podia contar uma team kill como kill
e propagar a contagem aos cálculos derivados.

Não há versão do parser ou origem individual gravada nas linhas históricas do
snapshot examinado. Por isso, o código antigo demonstra um mecanismo plausível,
mas não identifica, sozinho, a execução exata que escreveu cada linha. A auditoria
confronta os eventos e contadores em cada partida antes de propor correções.

Na reprodução de `cbb3e59` no ambiente atual, kills, deaths, K/D, headshots e HS%
coincidiram com os valores guardados dos vinte jogadores das duas demos iniciais.
ADR, KAST e rating não coincidiram. Isto reproduz o mecanismo das contagens, mas
não identifica a versão exata de todas as fórmulas que escreveu as linhas antigas.

## Conservação e regras de correção

`scripts/archive_match_evidence.ts` conserva os bytes comprimidos originais da
Valve ou uma cópia gzip das demos locais. Regista origem, hash, tentativas e
indisponibilidade. Um download completo ainda aguarda validação de descompressão.
Não existe eliminação automática dos arquivos.

`scripts/capture_scoreboard_snapshot.ts` conserva todos os campos das linhas antes
de considerar qualquer correção. É um snapshot de leitura, não uma transação que
bloqueie outros escritores.

`scripts/audit_archived_scoreboards.ts` verifica hashes, descompressão, identidade,
contadores e diferenças nas métricas derivadas. Pode dividir o lote em até quatro
partes independentes. A descompressão usa o Python local, sem instalação de pacotes.

Estes scripts **não escrevem correções na base de dados**. As exceções mantêm-se
explícitas. Uma eventual correção tem de ser calculada a partir da demo conservada,
reter o valor anterior e a versão da auditoria e não substituir equipas, resultados,
ranks ou métricas não demonstradas pelos dados.
