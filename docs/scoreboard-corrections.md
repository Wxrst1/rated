# Correções comprovadas das contagens

Em 20 de novembro de 2026 foi aplicado o lote `89dd562e0fc642edb8e57eac77dbdba5a4b83375f54132c590e2c59a723b993d`.

Foram corrigidos 39 registos de jogadores: kills adversárias, K/D, headshots, HS% e o saldo kills menos mortes. No mesmo lote, o falso 5K comprovado de AK48 passou de um ace para um 4K. As outras 755 linhas do lote original ficaram intactas, incluindo os controlos que já excluíam team kills. As médias existentes de K/D e HS% foram recalculadas para os jogadores registados afetados (uma linha de resumo mudou).

ADR, KAST, rating, equipas, resultados, ranks e telemetria não foram alterados. As seis demos indisponíveis e a exceção pré-jogo em Nuke continuam fora destas correções. Este lote não certifica métricas avançadas.

## Aplicação

`scripts/apply_scoreboard_corrections.ts --root=<arquivo>` simula toda a operação e faz ROLLBACK por defeito. `--apply` grava a transação. Requer DATABASE_URL administrativa; não recebe pedidos HTTP nem utiliza credenciais do browser.

O script compara o lote integral com o snapshot, bloqueia alterações concorrentes durante a transação, valida os candidatos contra eventos e contadores reconciliados, aplica apenas uma lista fechada de campos e compara o resultado integral. Qualquer divergência aborta todas as alterações. Não reutilizar o snapshot antigo para novas correções; uma segunda execução é recusada porque as linhas já mudaram.

`public.scoreboard_correction_history` conserva linhas completas antes e depois, hashes dos quatro ficheiros de evidência, hash do parser e hash da demo. Também conserva alterações dos resumos. RLS está ativa e os papéis anon, authenticated e service_role não têm permissões nesta tabela. Não é uma classificação de confiança nem um certificado de integridade de todas as métricas.

As evidências e os relatórios de simulação/aplicação estão em `temp-demos/evidence-archives/2026-11-20T04-48-44-011Z-77c8cd55-1418-4593-a696-b2848426472f`. Os arquivos são locais e ignorados por git. O relatório de aplicação distingue gravação efetiva de simulação; os ficheiros originais de candidatos continuam imutáveis com o estado original de preparação.

Testes cobrem reconciliação, duplicados, baseline alterado, falso ace não comprovado, alterações inesperadas por triggers e conservação do histórico. Uma simulação real com rollback precedeu a aplicação. A releitura separada pela API confirma os valores publicados.
