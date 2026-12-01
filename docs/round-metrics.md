# ADR e KAST por ronda — definição Rated v1

## Dano e ADR

O dano é a vida efetivamente removida a adversários. Exclui dano à própria equipa, a si próprio e dano causado pelo mapa. Não conta overkill. Os eventos registam vida restante e dano reportado; nas demos observadas existem diferenças de um ponto entre os dois. O registo de vida usa a redução observada, aceita diferenças de um ponto e marca discrepâncias maiores como parciais. Não é uma tentativa de adivinhar valores em falta.

O intervalo de dano inclui o período após `round_end` e antes da ronda seguinte, para corresponder ao contador do scoreboard. A vida de cada jogador é recolhida no início da ronda ou no freeze time antes do primeiro evento de combate. Um jogador já morto nesse momento não recebe crédito de sobrevivência.

O ADR divide esse dano pelas rondas em cujo registo inicial o jogador está presente, arredondando a uma casa decimal. **Antes de publicar**, o dano de cada jogador tem de coincidir exatamente com o contador de dano da demo, descontando o contador observado no início da partida. O hash da demo e a versão do parser permitem reproduzir o cálculo. Um contador ausente, uma diferença ou evidência de vida/rondas insuficiente deixam o ADR indisponível.

## KAST

Cada ronda conta uma única vez se o jogador tiver pelo menos uma destas condições até `round_end`:

- Kill a um adversário.
- Assistência registada a uma kill da sua equipa.
- Sobrevivência no final da ronda.
- A sua morte foi trocada por um colega que matou o seu atacante em até três segundos, na mesma ronda.

Team kills não são kills adversárias. Suicídios e mortes pelo mapa retiram sobrevivência. Assistências de flash atribuídas a adversários não recebem crédito. A morte de um jogador após `round_end` não retira a sobrevivência já fixada. O valor é a percentagem de rondas elegíveis, arredondada a uma casa decimal.

A identidade da ronda vem dos limites de início/fim, não da numeração específica de cada leitor. Não se exige 5v5 nem vitória a 13: Wingman, empates e prolongamentos usam as rondas efetivamente observadas. Rondas reiniciadas/incompletas, fases ou equipas desconhecidas e participantes em falta produzem estado parcial.

## Publicação e limites

`lib/roundMetrics.ts` mantém o registo por ronda. `lib/roundMetricPublication.ts` verifica, antes da primeira escrita, que os números publicados correspondem à evidência. `saveMatch` só grava o estado de qualidade depois de gravar as estatísticas. ADR/KAST parciais são `null`, nunca zero por ausência de dados. O rating derivado fica indisponível em novas importações cujo ADR não reconcilia; a calibração do Rated Rating é um trabalho separado.

`matches.round_history.metricQuality` conserva definições, estados, motivos, componentes do KAST, dano por ronda e confronto com contadores. O site distingue dados antigos sem auditoria, verificações passadas e dados parciais. `consistent` significa que estas verificações passaram; `independentlyValidated:false` deixa explícito que não equivale a uma revisão humana de todas as rondas ou à metodologia de outro fornecedor.

`scripts/audit_round_metrics.ts` testa demos locais sem escrever na base de dados. `scripts/audit_archived_round_metrics.ts` percorre os arquivos preservados, verifica hashes e identidade e compara as contagens básicas já corrigidas. `scripts/publish_round_metric_audit.ts` exige o lote completo, reconstrói os números a partir da evidência, simula com rollback por defeito e conserva linhas anteriores/novas no histórico privado quando usado com `--apply`. Falta de evidência suprime ADR/KAST; não inventa resultados nem modifica kills, mortes, ranks ou equipas.

## Cobertura do lote de 20 de novembro de 2026

Foram examinadas as 80 partidas do inventário original, com 794 registos de jogadores. As verificações passaram para ADR em 67 partidas (664 registos) e para KAST em 68 (674 registos). A cobertura inclui Ancient, Anubis, Cache, Dust II, Inferno, Mirage e Nuke, incluindo Wingman e prolongamento.

As exceções continuam explícitas: seis demos indisponíveis por HTTP 404, duas partidas sem participantes/limites de ronda completamente reconciliados, quatro com transições de vida a rever e uma com divergência de dano (KAST consistente nessa partida). A regra de publicação é mais restritiva do que a primeira extração: uma transição de vida inexplicada também suspende o KAST, preservando o resultado original da auditoria sem o reescrever.

O lote de publicação é `97ab3c61c8aa61201babadee1d9db590087075ece117d081f32d2b8bb1439b01`. Os ficheiros de aplicação distinguem `committed:false` (simulação revertida) de `committed:true` (gravação efetiva). O relatório `round-metric-publication-verification.json` é escrito apenas depois de comparar uma releitura independente pela API com o plano, conferir as 80 qualidades guardadas e confirmar as permissões privadas do histórico.

Os relatórios, diferenças por jogador, hashes e fontes de publicação ficam no arquivo local `temp-demos/evidence-archives/2026-11-20T04-48-44-011Z-77c8cd55-1418-4593-a696-b2848426472f`. As fontes conservadas em `round-metric-source-snapshot` correspondem à publicação, incluindo a política mais restritiva; as saídas originais dos três processos de auditoria permanecem imutáveis. Para uma execução futura, criar um novo lote e um novo snapshot; não sobrescrever este histórico nem reutilizar o snapshot anterior para corrigir dados que já mudaram.
