# Auditoria de equipas, resultados e K/D

## Executar

```powershell
npx tsx scripts/audit_scoreboard.ts --demo=temp-demos/visibility-audit-de_ancient.dem --demo=temp-demos/visibility-audit-de_dust2.dem
npx tsx --test tests/scoreboardAudit.test.ts
```

Sem `--demo`, gera apenas a comparação do snapshot existente. Os inputs são
`temp-demos/reprocess-v5/summary.json`, `inventory.json` e `scoreboard-checkpoint.json`.
Não são consultas ao estado atual da base de dados. Não há escritas na base de dados.

Cada execução conserva uma pasta própria em `temp-demos/scoreboard-audits`, com:

- `audit.json`: versão das regras, hash do código do parser, hash do relatório de
  origem, verificações de consistência e estado de cada partida;
- `REPORT.md`: diferenças jogador a jogador e contagens dos eventos nos casos lidos;
- `<matchId>.events.json`: eventos brutos e classificação observada;
- `<matchId>.dem.gz`: demo conservada em gzip, com SHA-256 do ficheiro descomprimido
  registado em `audit.json`. Não existe eliminação automática destes arquivos.

## Resultados iniciais de 20/11/2026

O snapshot contém 80 partidas. Há diferenças de kills em 29 partidas e 39 jogadores:
37 diferenças de uma kill e duas de duas kills. As mortes não diferem nesses 39
registos. Não foram detetadas contradições entre os resultados individuais, grupos
e scores guardados no snapshot; isto **não valida independentemente** esses grupos
ou scores.

Foram examinadas duas demos locais:

- `a333d245-bc30-4d9b-ba4f-33c4d918dffa`, Ancient: o jogador
  `76561199225914225` tem 16/16 guardado e 15/16 no parser. Os eventos não-warmup
  mostram 15 kills adversárias e uma team kill. No conjunto da partida, 167 kills
  adversárias + uma team kill + dois suicídios reconciliam as 170 mortes observadas.
- `9cf5b348-0d4a-4ee7-899f-c108c76afe86`, Dust II: o jogador
  `76561199095744972` tem 17/15 guardado e 15/15 no parser. Os eventos não-warmup
  mostram 15 kills adversárias e duas team kills. No conjunto da partida, 138 kills
  adversárias + duas team kills + um suicídio reconciliam as 141 mortes observadas.

Estes casos mostram uma diferença de definição/contagem compatível com a inclusão
de team kills nos dados guardados. Não demonstram qual número deve ser publicado
como kills do scoreboard, nem explicam automaticamente os restantes 27 casos.

## Limites e critério de publicação

A classificação usa os lados no próprio evento, sem inferir adversários quando
faltam equipas. A ausência da flag de warmup fica como fase desconhecida.
Eventos não-warmup não são automaticamente rondas válidas: reinícios, eventos
após o final e substituições de bots ainda exigem reconciliação.

A associação de uma demo local usa uma correspondência única de mapa, roster e
score (permitindo orientação invertida do score). Não é uma prova pelo identificador
de reserva e fica identificada como tal no relatório.

Não se impõe um vencedor com 13 rondas nem equipas fixas de cinco jogadores.
O snapshot apenas testa consistência interna e não certifica o resultado original.

Todos os casos continuam `needs-review` ou `pending-event-validation`. Os estados
ficam conservados **localmente por partida**; ainda não são estados persistidos
na base de dados nem um bloqueio de publicação do servidor. A UI continua a indicar
que o scoreboard está em revisão. Nenhuma correção de K/D deve ser feita a partir
deste relatório sem confrontar os contadores finais da demo e a validade das rondas.
