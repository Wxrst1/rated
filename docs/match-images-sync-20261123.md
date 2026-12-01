# Imagens das partidas e descoberta automática — 23/11/2026

## Imagens

A tabela misturava duas regras: uma miniatura de 64×42 e o estilo antigo de imagem de fundo absoluta, máscara em gradiente e opacidade 0,18. Foi separada uma área própria de imagem ao lado do nome e do estado: 7×4,5 rem em desktop e 4,25×3,5 rem no breakpoint móvel, imagem em fluxo normal, opacidade 1 e sem máscara. A mesma tabela serve o overview e o histórico. Radares e coordenadas não foram alterados.

Verificação visual no browser: miniaturas carregadas, 68×56 no viewport móvel, opacidade 1 e máscara none. Imagens e nomes deixaram de se sobrepor.

## Sincronização

A API local indicava bot pronto, duas contas com autorização válida e cursores, mas filas vazias. A consulta direta autorizada à Valve confirmou um código posterior ainda não descoberto na Wxrst; a conta if respondeu 202 sem código posterior.

O arranque só recuperava códigos já conhecidos depois de iniciar o bot. Passa agora também a pesquisar as contas autorizadas imediatamente após a inicialização, preservando SKIP_BOT. O agendamento passa de 30 para 10 minutos, mantendo a deduplicação existente por jogador na fila.

Resultado observado: descobertos e processados dois códigos novos na Wxrst, ambos Dust II, de 23/11 às 14:57:38 e 15:35:05 UTC. Partidas b88f87da-d77b-408a-98a3-8ca2d94897cf e 7000d717-1b53-4cca-a9fb-e418fccce246, ambas com dez linhas de jogadores e processed=true sem fail_reason. Não foi iniciada uma segunda sessão do bot.

O perfil atualiza silenciosamente a cada 60 segundos em primeiro plano, a cada 10 segundos enquanto há importações pendentes e ao recuperar foco/visibilidade. A atualização periódica evita sobreposição e usa um timeout de 15 segundos. Isto não substitui o agendamento do servidor: fechar o servidor local interrompe a pesquisa e as filas em memória.

Validação: 118 testes passaram, incluindo nova regressão que exige descoberta imediatamente após inicializar o bot. TypeScript e build aprovados; permanece o aviso de tamanho do chunk Astryx. Não foi alterada a autorização de nenhuma rota.
