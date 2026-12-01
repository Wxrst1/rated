# Rated.gg — handoff do projeto

Atualizado em **20/11/2026**, Europe/Lisbon.

**Projeto:** `C:/Users/telmo/Desktop/Rated.gg`  
**Site local:** <http://localhost:3000>  
**Arquitetura interativa:** <http://127.0.0.1:4378>

## 1. Objetivo e estado real

Rated.gg é uma plataforma de análise de Counter-Strike 2: perfis Steam, histórico de partidas, evolução de rank, encontros entre jogadores, análise de demos e comunidade. A referência de profundidade e experiência é CSRep/Leetify, mantendo identidade própria escura com lima.

Existe uma aplicação funcional, com importação automática e interface interativa. **Não está demonstrado que todas as estatísticas tenham a precisão ou a metodologia desses serviços.** As correções comprovadas foram publicadas com histórico; os casos sem evidência suficiente ficam parciais e as métricas avançadas continuam experimentais.

Última consulta efetiva a `GET /api/health`, em **20/11/2026 às 10:26:10 UTC**:

| Serviço | Estado observado |
|---|---|
| Servidor | `healthy` |
| Bot Steam | `ready` |
| Supabase | `ok` |
| Crawl, metadata, download e parse | Zero trabalhos ativos ou em espera |
| Downloads com retry pendente | Zero |

Este é um estado datado, não uma garantia de disponibilidade futura. O endereço localhost é desenvolvimento local; não comprova um deployment público.

## 2. Funcionalidades existentes

| Área | Implementado |
|---|---|
| Acesso | Steam OpenID, sessão, login/logout, dashboard e definições da conta |
| Pesquisa | Steam ID, links de perfil e resolução de vanity; pré-visualização e páginas públicas |
| Importação | Código de autenticação do histórico e share code inicial; crawl, metadata GC, download e parsing |
| Recuperação | Espera inicial e retries de downloads, códigos pendentes/falhados e recuperação de trabalho a partir dos dados guardados |
| Perfil | Overview, histórico com filtros, evolução Premier, atividade, distribuições de métricas e amostras disponíveis |
| Partidas | Scoreboard, seleção de jogador, rondas, armas, utilidade, duelos, heatmap e reprodução 2D |
| Heatmap | Localizações de kills/deaths, jogador/partida, rondas, eventos e densidade; transformação de coordenadas por mapa |
| Ranks | Premier e ranks competitivos/Wingman quando registados nas fontes; não inventar rank quando falta evidência |
| Encontros | Jogadores encontrados como colegas e adversários; agregação no perfil |
| Comunidade | Reviews, votos e reputação comunitária; não equivalem a um veredicto anti-cheat |
| Relatórios | Análises de IA de partida/perfil, com acesso do proprietário e indicação de análise estimada |
| Qualidade | Estado por partida/métrica, confronto do dano com contadores da demo, campos parciais indisponíveis e histórico de correções |

Existir uma funcionalidade não significa que tenha sido auditada exaustivamente em todas as partidas. Em particular, encounters, ranks, economia, utilidade e métricas avançadas ainda exigem validações adicionais conforme a área.

## 3. Stack e arquitetura

- **Frontend:** React 19, TypeScript, Vite, React Router e Tailwind 4.
- **Interface:** Astryx Core/Neutral/CLI **0.7.16**, StyleX, Lucide, Framer Motion e Anime.js. Parte da visualização continua personalizada.
- **Backend ativo:** Express em Node.js/TypeScript, executado com `tsx`. Next.js está nas dependências, mas não é o servidor principal desta aplicação.
- **Dados:** Supabase/PostgreSQL. Redis suporta cache e sessões, com alternativas locais nos caminhos implementados.
- **Steam:** Passport Steam, Steam User e Game Coordinator.
- **Demos:** `@laihoe/demoparser2` como leitor principal, `cs2parser` como alternativa para streams incompatíveis e análise adicional de ticks/geometria.
- **IA:** integração Gemini, opção Ollama e alternativa local `tactical-engine`; não assumir que um serviço externo está configurado.

### Organização do servidor

O antigo servidor monolítico foi separado, preservando as funções públicas e a ordem de registo. O entrypoint passou de cerca de 2.543 para 150 linhas.

| Local | Responsabilidade |
|---|---|
| [server.ts](C:/Users/telmo/Desktop/Rated.gg/server.ts) | Montagem do servidor e dependências |
| [server/middleware.ts](C:/Users/telmo/Desktop/Rated.gg/server/middleware.ts) | Segurança, logging e fallbacks HTTP |
| [server/session.ts](C:/Users/telmo/Desktop/Rated.gg/server/session.ts) | Sessões e Passport |
| [server/startup.ts](C:/Users/telmo/Desktop/Rated.gg/server/startup.ts) | Vite/static, listen, bot e recuperação inicial |
| [server/routes](C:/Users/telmo/Desktop/Rated.gg/server/routes) | Rotas agrupadas por funcionalidade |
| [server/services](C:/Users/telmo/Desktop/Rated.gg/server/services) | Consultas e enriquecimento de perfis |
| [server/profile](C:/Users/telmo/Desktop/Rated.gg/server/profile) | Histórico, resumos, encontros e ranks |

As rotas públicas de stats/feed/health continuam antes das sessões. Os testes de montagem fixam essa ordem. Não alterar esse comportamento inadvertidamente numa refatoração.

### Pipeline

```text
Conta Steam + códigos do utilizador
  → crawl dos share codes
  → metadata pelo Game Coordinator
  → download da demo
  → parsing de eventos e contagens
  → verificação de ADR/KAST
  → gravação de estatísticas e qualidade
  → análise de ticks/geometria e evidência avançada
  → perfis, partidas e distribuições
```

O pipeline em [lib/matchQueue.ts](C:/Users/telmo/Desktop/Rated.gg/lib/matchQueue.ts) usa **filas em memória (`SimpleQueue`)**, com interfaces compatíveis com chamadas existentes. A presença de BullMQ nas dependências não significa que os trabalhos estejam numa fila durável Redis. Há recuperação baseada em dados guardados, mas reiniciar pode perder trabalhos/timers que ainda só existam em memória.

O bot precisa de um processo ativo e de sessão GC válida para as operações que dependem dele. Steam Guard é autenticação da sessão; um código temporário não é uma credencial permanente do histórico. Código de autenticação do histórico e share code têm funções distintas. O crawl percorre a cadeia acessível a partir do seed; não promete recuperar todo o passado sem demos/códigos disponíveis.

## 4. Dados: o que foi auditado e corrigido

### Contagens básicas

O lote histórico auditado contém **80 partidas e 794 registos de jogadores**. Isto é a dimensão do lote, não um contador permanente de toda a base de dados.

- Foram conservadas **74 demos comprimidas**; seis fontes responderam HTTP 404.
- As 29 partidas inicialmente divergentes foram conservadas e examinadas.
- **39 registos** incluíam team kills nas kills: 37 com excesso de uma kill e dois com excesso de duas, totalizando 41 eventos.
- Outros **14 jogadores com team kills já tinham contagens corretas**. Não subtrair team kills indiscriminadamente.
- Foram corrigidos kills, K/D, headshots, HS% e saldo nos casos comprovados.
- Um falso ace comprovado de AK48 passou de 5K para 4K: quatro adversários e um colega na mesma ronda.
- A operação preservou os outros 755 registos e guardou valores anteriores/novos em histórico privado.
- Na exceção Nuke de contadores pré-jogo, não converter automaticamente 17 mortes competitivas em 18: havia uma morte pré-partida retida no contador acumulado.

Lote de contagens: `89dd562e0fc642edb8e57eac77dbdba5a4b83375f54132c590e2c59a723b993d`.

### ADR e KAST

Foi implementado um registo por ronda, confrontado com os contadores da demo antes de publicar ADR:

| Resultado publicado | Partidas | Registos de jogadores |
|---|---:|---:|
| ADR com verificações passadas | 67 | 664 |
| KAST com verificações passadas | 68 | 674 |
| Ambas as métricas consistentes | 67 | 664 |

As outras **13 partidas** incluem sete com exceções de cálculo/evidência e seis sem demo. Uma das sete permite publicar KAST, mas não ADR. As métricas são tratadas separadamente.

Definições Rated v1:

- **Kills:** adversários; team kills não são kills adversárias. Suicídios e mortes pelo mapa contam como morte.
- **Dano:** vida efetivamente retirada a adversários, sem overkill nem dano à própria equipa. Inclui o intervalo após `round_end` para reconciliar com o scoreboard.
- **ADR:** esse dano dividido pelas rondas elegíveis do jogador. Exige igualdade exata com contador final menos contador inicial da demo.
- **KAST:** pelo menos uma kill adversária, assistência válida à equipa, sobrevivência no `round_end` ou morte trocada por colega em até três segundos, na mesma ronda.
- **Ausência de evidência:** `null`, não zero. Uma transição de vida inexplicada também impede publicar o KAST baseado em sobrevivência.

O lote de ADR/KAST alterou apenas `damage`, `adr` e `kast` nos registos de estatísticas, publicou qualidade nas 80 partidas e atualizou os resumos correspondentes. **Não recalculou o Rated Rating histórico.** A releitura independente pela API confirmou a conservação de resultados, metadata e restantes campos do scoreboard.

Lote ADR/KAST: `97ab3c61c8aa61201babadee1d9db590087075ece117d081f32d2b8bb1439b01`.

`consistent` significa que as verificações definidas passaram. A evidência conserva `independentlyValidated:false`: não declarar uma revisão humana de todas as rondas nem equivalência com Leetify/CSRep.

### Sete exceções a investigar

| Match ID | Motivo atual |
|---|---|
| `e091ea12-4e5c-45e0-8e97-908cc8532941` | Participantes/limites de ronda incompletos; dano não reconcilia |
| `f116844f-8939-4d6c-81c0-f0318d353028` | Participantes/limites de ronda incompletos; dano não reconcilia |
| `cf31ac9c-e683-4487-b878-4e9b593bbd70` | Transição de vida e divergência de dano |
| `fdc6fed9-3152-491a-9697-02e9852eb529` | Transição de vida e divergência de dano |
| `3a0a7b96-2d5f-4066-8dad-2ef8a82824ef` | Vida passa de 0 para 92 num evento; sobrevivência precisa de revisão |
| `dd2309de-aa39-4cc6-bf9b-a66c32c59992` | Vida passa de 0 para 69 num evento; sobrevivência precisa de revisão |
| `82119c37-e90c-4f00-a076-5ba12bdcaf2a` | Dano de Wxrst: eventos 2285, contador 2385; KAST consistente |

Estes são sintomas observados, não causas já demonstradas. Não assumir respawn, round restart ou outro motivo sem confrontar a demo.

### Arquivo de evidência e publicação

Diretório essencial, **ignorado por git**:

```text
C:/Users/telmo/Desktop/Rated.gg/temp-demos/evidence-archives/2026-11-20T04-48-44-011Z-77c8cd55-1418-4593-a696-b2848426472f
```

Contém demos comprimidas, hashes, snapshots, fontes conservadas, eventos, candidatos, simulações e relatórios de aplicação/verificação. Consultar especialmente:

- [Relatório ADR/KAST](C:/Users/telmo/Desktop/Rated.gg/temp-demos/evidence-archives/2026-11-20T04-48-44-011Z-77c8cd55-1418-4593-a696-b2848426472f/ROUND-METRICS-REPORT.md).
- [Verificação da publicação](C:/Users/telmo/Desktop/Rated.gg/temp-demos/evidence-archives/2026-11-20T04-48-44-011Z-77c8cd55-1418-4593-a696-b2848426472f/round-metric-publication-verification.json).
- [Relatório dos contadores](C:/Users/telmo/Desktop/Rated.gg/temp-demos/evidence-archives/2026-11-20T04-48-44-011Z-77c8cd55-1418-4593-a696-b2848426472f/COUNTER-REPORT.md).

Não apagar estes arquivos como limpeza de temporários: um hash não permite recuperar uma demo expirada. Um clone git não os restaura; é necessária uma política separada de backup e retenção.

Os scripts administrativos simulam com rollback por defeito. A aplicação explícita exige snapshot compatível, validação e histórico. **Não reaplicar os snapshots antigos**, agora que os valores foram corrigidos. Para um novo lote: novo snapshot, nova evidência, novo plano e comparação antes de escrever.

## 5. Métricas avançadas e confiança

- Preaim, reaction time, crosshair placement e scores derivados são **experimentais**.
- O preaim atual usa o ângulo aproximadamente 80 ms antes do primeiro tiro elegível de duelos independentes, com intervalo de 250 ms para excluir spray; agrega pela mediana. Não equivale automaticamente à definição Leetify.
- Um valor de 1,9°, 2° ou 2,7° não demonstra que alguém seja melhor do que profissionais nem que faça cheating.
- A evidência depende de geometria disponível, snapshots, oclusão, smokes e flashes. Dados ausentes não devem virar zero.
- Os sinais experimentais exigem amostra: pelo menos dez partidas elegíveis e 100 tiros distintos; uma partida precisa de cinco duelos elegíveis.
- Não há ban automático, penalização de reputação ou veredicto “limpo/cheater” associado a estes sinais.
- Rated Trust de performance continua sem calibração; votos comunitários são outra fonte, com outro significado.
- Não reativar badges de nível baseadas no rating não validado.
- Relatórios de IA são estimados. As chaves de cache atuais não incluem uma revisão/hash completo das métricas; rever invalidação após reprocessamentos antes de depender de relatórios antigos.

Documentação das limitações: [review-signals.md](C:/Users/telmo/Desktop/Rated.gg/docs/review-signals.md).

## 6. Ace da conta if e seleção de jogador

Caso de regressão importante:

- Conta **if**: Steam ID público `76561199834318197`.
- Ancient de **15/11/2026 às 18:17:20 UTC**, partida `a052797a-4140-4069-89c7-13ba4a64ebcb`, 26/12.
- O ace estava guardado como **1** antes e depois dos dois lotes; cinco vítimas adversárias na mesma ronda constam dos eventos.
- O problema era de apresentação: não havia destaque no histórico e a análise selecionava inicialmente outro jogador.
- Agora há badge de ace no histórico/scoreboard e a seleção segue a conta consultada, preservando a escolha manual.
- [Reprodução direta](http://localhost:3000/match/a052797a-4140-4069-89c7-13ba4a64ebcb?tab=analysis&player=76561199834318197).

A outra conta usada nas verificações foi Wxrst, Steam ID público `76561199225914225`. IDs públicos não substituem os códigos privados de acesso ao histórico; estes não estão neste documento.

## 7. Interface e Astryx

Aplicado às páginas e componentes comuns: home, navegação, rodapé, perfis, partidas, leaderboard, dashboard/settings e login.

- Tema escuro/lima preservado, títulos mais compactos, superfícies e tabelas consistentes.
- Componentes reais Astryx: Button, TextInput, Card, TabList/Tab, Selector, Skeleton e Tooltip.
- Estados de carregamento/erro, foco por teclado, feedback de clique e redução de movimento.
- Qualidade resumida num indicador compacto; o detalhe continua acessível por tooltip e teclado.
- Pesquisa com Enter, abas e contexto do jogador verificados no navegador.
- Perfil verificado a 390px, sem overflow horizontal da página; tabelas podem ter scroll local.
- O filtro do leaderboard mantém a posição original, em vez de renumerar o resultado filtrado como #1.
- A chave de acesso Steam fica mascarada no formulário.

Há estilos e visualizações personalizados. **Não é uma conversão integral de todo o HTML/CSS legado para componentes Astryx.** O diagnóstico oficial não encontrou falhas, mas assinalou código personalizado e um aviso de deteção do shim Windows. O shim foi lido e aponta para a CLI oficial instalada.

Skill oficial instalada em `C:/Users/telmo/.codex/skills/astryx/SKILL.md`, origem `meta/astryx`, commit `77a11ae0d2305c3f261190161248853f5741b52b`. Biblioteca, tema e CLI estão alinhados em 0.7.16; a CLI foi instalada sem scripts de instalação. Noutra máquina, instalar a skill separadamente: `npm ci` restaura as dependências do projeto, não as skills pessoais.

Usar a CLI explícita para evitar confusão com o pacote npm não relacionado chamado `astryx`:

```powershell
npx --no-install @astryxdesign/cli component Button
npx --no-install @astryxdesign/cli doctor --built dist --json
```

Guias: [design-system.md](C:/Users/telmo/Desktop/Rated.gg/docs/design-system.md) e [astryx-agent-guide.md](C:/Users/telmo/Desktop/Rated.gg/docs/astryx-agent-guide.md).

## 8. Segurança e base de dados

- Steam login, sessão e operações privadas mantêm os seus guards.
- `POST /api/matches/:matchId/analyze` e `POST /api/player/:idOrVanity/ai-report` exigem o proprietário; não usar como fallback o primeiro jogador da partida.
- Stats/feed/health, perfis, pesquisa, reviews públicas, leaderboard, redirects Steam e detalhes de partidas são deliberadamente públicos. Não adicionar `requireOwner` indiscriminadamente a esses GETs.
- Leituras públicas podem ter efeitos de sincronização/enriquecimento de identidade; não descrevê-las todas como funções sem efeitos laterais.
- O histórico `public.scoreboard_correction_history` tem RLS e nega leitura/escrita aos papéis `anon`, `authenticated` e `service_role`. As rotinas administrativas usam a ligação PostgreSQL administrativa.
- A função de gravação da evidência de duelos é restrita ao backend/service role.
- Credenciais Supabase administrativas, passwords, cookies, códigos Steam Guard e códigos privados de histórico não devem ir para frontend, logs de entrega ou documentação.

O schema de referência está em [master_schema.sql](C:/Users/telmo/Desktop/Rated.gg/master_schema.sql) e há migrações em [migrations](C:/Users/telmo/Desktop/Rated.gg/migrations). **A criação do histórico de scoreboard tem de preceder a migração de histórico de métricas por ronda.** Os nomes partilham a data: não assumir que a ordem alfabética é uma instalação correta. Confirmar o schema real numa instalação nova, em vez de assumir equivalência automática com a base atual.

A revisão anterior de skills está em `C:/Users/telmo/Desktop/Rated.gg/audits/skillspector-2026-11-19`. Não foi demonstrado um compromisso de conta neste trabalho; isso não equivale a uma auditoria forense completa da máquina.

## 9. Configuração e execução

Trabalhar na pasta do projeto. Os valores reais permanecem no `.env` local e nas sessões locais do bot; este ficheiro só documenta nomes.

| Finalidade | Variáveis |
|---|---|
| App/Steam/sessão | `APP_URL`, `STEAM_API_KEY`, `SESSION_SECRET` |
| Dados | `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` |
| Cache/sessões | `REDIS_URL` |
| Bot | `STEAM_BOT_USERNAME`, `STEAM_BOT_PASSWORD`; sessão em diretório local |
| Administração SQL | `DATABASE_URL` |
| FACEIT opcional | `FACEIT_API_KEY` |
| Geometria | `RATED_MAP_COLLISION_DIR` |
| IA opcional | `AI_PROVIDER`, `GEMINI_API_KEY`, `OLLAMA_URL`, `OLLAMA_MODEL` |

Outras opções existem no código, como `PORT`, `SKIP_BOT`, `TRUST_PROXY` e `STEAM_BOT_DATA_DIR`. Não transformar `STEAM_GUARD_CODE` num valor permanente: o código é temporário. A lista da IA não está integralmente exemplificada no `.env.example`; consultar a implementação antes de configurar um provider.

```powershell
Set-Location 'C:\Users\telmo\Desktop\Rated.gg'
npm run dev         # Desenvolvimento com o funcionamento normal do bot
npm run dev:nobot   # Desenvolvimento da interface sem iniciar o bot
npm test
npm run lint        # TypeScript --noEmit
npm run build
```

`npm start` executa o servidor; o modo de produção depende também da configuração de ambiente e do build. `npm run preview` é preview Vite, não o backend completo com bot. Não iniciar uma segunda instância normal por cima da existente: pode duplicar sessões e trabalho de importação.

## 10. Verificações e documentação

Última suite completa: **98 testes passaram**. TypeScript (`tsc --noEmit`) e `vite build` passaram com divisão de chunks (`index.js` = `69.40 kB`, abaixo dos 895 kB originais).

Cobertura inclui autorização dos relatórios, ordem das rotas, resposta completa de perfil, fallback de sessão, startup, equipa/resultado, contagens, arquivos, ADR/KAST, publicação, sinais experimentais, geometria, fixtures determinísticas de duelos, fila durável + retenção de demos, ordem de migrações, extração de helpers de frontend, ace visível e seleção do jogador.

Limites: testes não certificam todos os dados de produção, todas as APIs externas, login Steam real em cada ambiente ou todas as rondas à mão. A verificação visual recente usou páginas públicas; o dashboard protegido redirecionou corretamente o visitante para login.

Documentos de referência:

- [Servidor e refatoração](C:/Users/telmo/Desktop/Rated.gg/docs/server-refactor.md).
- [Definições das contagens](C:/Users/telmo/Desktop/Rated.gg/docs/scoreboard-counting.md).
- [Correções publicadas das contagens](C:/Users/telmo/Desktop/Rated.gg/docs/scoreboard-corrections.md).
- [ADR/KAST e publicação](C:/Users/telmo/Desktop/Rated.gg/docs/round-metrics.md).
- [Sinais experimentais](C:/Users/telmo/Desktop/Rated.gg/docs/review-signals.md).
- [Processamento durável](C:/Users/telmo/Desktop/Rated.gg/docs/durable-processing.md).
- [Deploy em produção](C:/Users/telmo/Desktop/Rated.gg/docs/production-deployment.md).
- [Sistema visual](C:/Users/telmo/Desktop/Rated.gg/docs/design-system.md).

O Floorplan local descreve **190 ficheiros de código, 31 rotas detetadas e 24 módulos**, com as descrições completas na última atualização. O mapa está ignorado por git. É um apoio à navegação, não uma auditoria de segurança conclusiva; a indicação de leitura pública de descoberta é intencional.

## 11. Estado do roadmap (concluído em 2026-11-21 / 2026-11-22)

Todos os 7 passos originais + calibração de aim + evolução de Trust/Anomalies foram concluídos com snapshot, dry-run, publicação auditada em `public.scoreboard_correction_history` e 98 testes a passar:

1. **[Concluído] 7 exceções ADR/KAST:** corrigido em `lib/roundMetrics.ts` e `lib/demoParser.ts`; publicado via `scripts/publish_round_metric_exceptions.ts` (lote `2026-11-21-round-metrics-7-exceptions`, `74/74` demos arquivadas `consistent`).
2. **[Concluído] Métricas derivadas:** `lib/derivedMetrics.ts` + backfill em `76/76` partidas com demo via `scripts/publish_derived_metrics_backfill.ts` (lote `2026-11-21-derived-metrics-backfill`, `739` linhas de jogadores).
3. **[Concluído] Rated Rating v2 + invalidação de cache IA:** `lib/ratedRating.ts` (KAST real, sem fallback 50%), fingerprint de métricas em `server/routes/reports.ts`, publicado via `scripts/publish_rated_rating_v2.ts` (lote `2026-11-21-rated-rating-v2`, `752` linhas) + limpeza de ratings legados nas 6 demos expiradas (`HTTP 404`) via `scripts/null_unverified_legacy_ratings.ts` (lote `2026-11-22-null-legacy-unverified-ratings`, `60` linhas).
4. **[Concluído] Validação de duelos + calibração CSRep/Leetify:** fixtures determinísticas em `tests/duelValidationFixtures.test.ts`; `TTD` (`mean <= 1500 ms`), `Crosshair placement` (onset em todos os duelos) e `Preaim` (`-350 ms` antes do onset em todos os duelos) calibrados em `lib/tickParser.ts` e publicados em `76/76` partidas via `scripts/publish_calibrated_aim_metrics.ts` (lote `2026-11-22-calibrated-aim-metrics`, `754` linhas).
5. **[Concluído] Processamento durável e retenção:** `migrations/20261121_durable_match_jobs.sql`, `lib/durableQueue.ts`, `lib/demoRetention.ts`, `worker.ts` e observabilidade em `/api/health`.
6. **[Concluído] Produção e bundles:** `manualChunks` em `vite.config.ts`, `scripts/run_migrations.ts`, `.env.example` completo e `docs/production-deployment.md`.
7. **[Concluído] Organização do frontend + UI Trust/Anomalies:** extração de `ScoreboardTable.tsx`, `EncountersSection.tsx`, `ProfileWidgets.tsx`, `src/lib/displayHelpers.ts`; evolução de `ProfileTrust.tsx` e `ReviewSignals.tsx` com breakdown factual e 4 cartões de verificação sem veredictos inventados.

## 12. Instruções práticas para a próxima pessoa/IA

- Ler este documento e os guias de dados antes de alterar fórmulas.
- Consultar o Floorplan e verificar o estado real do serviço; não assumir que o processo continua ligado.
- O workspace tem muitas alterações anteriores, incluindo ficheiros ainda não versionados. **Não fazer reset/clean nem reverter alterações alheias.** Não foi feito commit/merge de toda esta evolução nesta entrega.
- Não apagar demos, snapshots ou sessão do bot para resolver um problema de UI.
- Não somar/subtrair kills em lote por hipótese, nem substituir números só porque uma versão nova do parser difere.
- Não esconder uma inconsistência com zero, médias artificiais, rank inventado ou badge de confiança.
- Manter Steam IDs e identificadores Valve de 64 bits como strings/BigInt nos limites adequados; não passar por `Number` e perder dígitos.
- Separar a evidência bruta, o cálculo, a qualidade e a publicação. Usar novos lotes e histórico para correções.
- Respeitar a preferência do utilizador por ação autónoma, progresso visível, design interativo e funcionalidades com dados fiáveis. Pedir confirmação só quando necessária para uma ação concreta.

**Próximos passos opcionais:** commit organizado no Git, deploy de produção (Web + `npm run worker` + `npm run migrate` + `REDIS_URL` válido), gráfico Premier com toggle Rank/Performance + linha de tendência, e métrica `Head accuracy`.


## Atualização — 23/11/2026: Demo intelligence e produto

Ver [demo-intelligence-20261123.md](docs/demo-intelligence-20261123.md) para a implementação e limites atuais: Gemini testada com dados sintéticos; referência agregada de 77 demos / 584 jogadores / 11.006 duelos com atualização após processamento; painel de amostra/IA no perfil; atalho Steam em /tools; leaderboard pelo último rank com 100 entradas verificadas; thumbnails locais de dez mapas sem alterar radares. Não existe ainda um classificador supervisionado de cheats ou fine-tuning da Gemini. Última validação: 104 testes, TypeScript e build aprovados. O modelo JSON precisa de armazenamento partilhado numa implantação com várias máquinas.

## Atualização — 23/11/2026: primeira fase de integridade

Auditoria atual de 82 partidas / 814 registos: sem contradições internas de resultado, K/D ou limites de multi-kills; 55 totais de rondas corrigidos com auditoria consistente e histórico conservado. Restam cinco divergências de rondas com evidência parcial. Ver docs/data-integrity-20261123.md. `npm run audit:data` é apenas leitura e não certifica precisão independente. Novas proteções bloqueiam grupos inválidos antes de gravar e totais de rondas contraditórios antes de publicar.

## Atualização — 23/11/2026: qualidade dos relatórios de IA

Relatórios preservam métricas ausentes, incluem zeros reais nas médias e deixam de contar team kills nos destaques. Gate de perfil: dez partidas com ADR/KAST/rating disponíveis; abaixo disso só resumo factual. Cache v3. Ver docs/ai-evidence-20261123.md para limites e testes. Suite completa: 113 testes e TypeScript aprovados. Nenhum provider externo chamado nesta alteração.

## Atualização — cronologia e evidência dos relatórios

Coaching usa as últimas 40 partidas por data na base, verificado com SQL independente nas duas contas. Gate exige concordância com auditoria por ronda; resposta inclui dataQuality e o perfil mostra período/cobertura após gerar o relatório. 117 testes, TypeScript e build passaram. Não houve chamadas a providers externos nem escritas de estatísticas. Detalhes em docs/ai-evidence-20261123.md.

## Atualização — imagens e sincronização automática

Corrigido conflito CSS que escondia miniaturas na tabela. Pesquisa das contas autorizadas passa a correr imediatamente após o bot arrancar e a cada 10 minutos. Duas Dust II de 23/11 importadas na Wxrst com dez jogadores, processed=true e sem erro; a Valve não devolveu código posterior para if. Perfil passa a atualizar em primeiro plano mesmo sem partidas pendentes previamente visíveis. Ver docs/match-images-sync-20261123.md. 118 testes aprovados.

## Atualização — histórico compacto conforme referência

Tabela Astryx com imagem de fundo por mapa, W/L/D, rank, KDA/diferenças, FK/FD, ADR, TTD, preaim, datas e ações reais. Ordenação funcional, qualidade em tooltip e scroll contido. Ver docs/dense-match-history-20261123.md. 120 testes, TypeScript e build passaram; navegação de replay e ordenação verificadas no browser.
