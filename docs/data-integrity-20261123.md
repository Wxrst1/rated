# Fase 1 — integridade dos dados, 23/11/2026

Auditoria atual: 82 partidas e 814 registos de jogadores, lidos numa transação PostgreSQL `REPEATABLE READ READ ONLY`. Executar novamente com `npm run audit:data`. Relatórios locais em `audits/data-integrity/`.

Não foram encontradas contradições internas entre grupos, resultados, K/D, kills/deaths, plus-minus, headshots e limites de multi-kills. Isto não é confirmação independente das equipas ou de cada evento: uma orientação errada mas internamente consistente continua possível. A verificação dos aces apenas identifica contagens impossíveis; não confirma todos os aces contra as demos.

Foram encontradas 60 diferenças entre `rounds_played` e a soma do resultado. Corrigidas 55 em que o total antigo era exatamente uma ronda superior e a auditoria v1 existente, com estado `consistent`, continha exatamente o total do resultado, em intervalos completos sem sobreposição. Nenhuma kill, morte, rating, ADR, KAST, equipa ou resultado foi alterado.

Lote: `2315098e04bce5d304c32ec13a545776e358528104f655ceecdcff7ee0c17900`. Registos completos antes/depois guardados em `public.scoreboard_correction_history`, com cópia local anterior à aplicação. O script `scripts/repair_round_totals.ts` gera um plano sem escrita por defeito; `--apply` executa em transação e verifica que nenhum outro campo da partida mudou.

Permanecem cinco totais divergentes, com auditoria parcial e sem lista de rondas confirmada:

- `0e18a95a-e54d-4fce-b548-ee9dc9b3a825`
- `4bc1fc5b-a479-45bc-af65-3a287af097b3`
- `5fd763f7-bdd1-4b47-82a1-04446518a3f5`
- `c8cc5c0e-d958-4146-9485-8757990c3af5`
- `ca4c9dd4-d6b4-4789-b298-5bd5acb60f04`

Nas cinco exceções o motivo conservado é `HTTP 404`: a demo foi registada como indisponível. Não se voltou a testar o download nesta fase. Não foram corrigidas por inferência a partir do resultado. Há 76 partidas com auditoria de métricas por ronda consistente e seis parciais; nenhuma está marcada como independentemente validada. Os números publicados de ADR/KAST coincidiram com a evidência consistente guardada nos casos auditados.

Validação: suite completa com 107 testes aprovada; depois da última adição de teste, os 15 testes relacionados e TypeScript passaram. Floorplan atualizado com 245 ficheiros e 32 rotas, sem alertas importantes do scanner; a leitura pública da pesquisa continua intencional. Isto não substitui uma auditoria de segurança.

Prevenção: a gravação recusa grupos diferentes de 0/1 antes de escrever metadados; não converte um grupo desconhecido em equipa 2. A publicação das métricas recusa totais inválidos ou diferentes da soma do resultado. Empates, prolongamentos e finais atípicos não exigem um score fixo de 13 nem um roster fixo de dez jogadores.

Próxima validação necessária: confrontar a identidade das equipas e as contagens com evidência independente da demo, investigar as cinco exceções sem forçar números e só depois avançar a calibração da IA. As verificações atuais não estabelecem equivalência com Leetify/CSRep.

## Tentativa de recuperação — 23/11/2026

Foram novamente consultados os cinco URLs Valve: os downloads completos continuam indisponíveis. Um pedido parcial à Dust II `c8cc5c0e` respondeu inicialmente 206, mas o download integral e a inspeção posterior devolveram HTTP 404, 216 bytes de XML de erro, sem assinatura BZip2. Não foi recuperada nenhuma demo nem alterado qualquer dado.

Pesquisa local por identificador/nome Valve no projeto, Downloads e pastas padrão do CS2: 107 ficheiros de demo examinados pelos nomes, sem correspondências. Isto não exclui demos renomeadas, outras bibliotecas Steam, outros discos ou cópias de participantes. Evidência em `audits/data-integrity/replay-recovery-20261123.json` e `temp-demos/evidence-archives/recovered-20261123/recovery.json`. O HTTP 206 isolado não comprova um replay válido.
