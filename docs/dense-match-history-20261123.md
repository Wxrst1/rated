# Histórico compacto — 23/11/2026

A tabela partilhada pelo overview e histórico passa a usar Astryx Table em densidade compacta, com imagem panorâmica como fundo da célula do mapa. Resultados W/L/D e diferenças positivas/negativas usam as cores semânticas da marca B. O rank usa os assets de Premier existentes, sem tiers inventados.

Colunas: mapa, resultado, modo, rank Premier, K/D/A, diferença K−D, FK, FD, diferença de aberturas, ADR, TTD, preaim, data e ações. O backend passa a incluir firstKills/firstDeaths quando os valores existem. Campos ausentes mostram travessão. As métricas avançadas conservam a indicação experimental nos títulos explicativos.

A ordenação numérica e por data é funcional, estável e mantém valores ausentes no fim em ambos os sentidos. Não modifica o array original. A data começa pelas partidas recentes. Links do mapa e detalhes preservam o contexto do jogador; o comando de replay abre a aba de rondas existente. A qualidade não desaparece: passa a ícone focável com a explicação completa no tooltip.

A grelha tem larguras explícitas para impedir números cortados. Em ecrãs estreitos, o scroll fica dentro da tabela sem alargar a página. Hover discreto no mapa respeita reduced-motion.

Validação: 120 testes passaram, TypeScript e build aprovados. Regressão de resposta do perfil atualizada apenas no contrato de seleção FK/FD. Verificação real no browser da tabela, ordenação ADR (149,1 no topo), retorno à ordem cronológica e abertura da página de rondas da Dust II mais recente. Nenhuma estatística foi alterada na base por este redesign. Permanece o aviso de tamanho do bundle Astryx.

## Ajuste de alinhamento — 23/11/2026

Removida a transformação animada das linhas da tabela: a combinação com bordas colapsadas produzia traços e sobreposições. A grelha usa agora bordas separadas sem espaçamento e conteúdo contido nas células. Valores e ações centrados vertical/horizontalmente; o texto do rank fica centrado na área útil do badge e herda getPremierColor, incluindo todos os escalões disponíveis. Não foram alteradas estatísticas.

Verificação real no browser: zero linhas transformadas, border-collapse separate, alinhamento center e cores Premier aplicadas aos números. TypeScript e build passaram; Astryx doctor executado sobre o build.
