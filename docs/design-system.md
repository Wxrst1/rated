# Rated.gg — interface Astryx

O site usa `@astryxdesign/core`, `@astryxdesign/theme-neutral` e a CLI oficial `@astryxdesign/cli` na versão 0.7.16. A skill oficial Astryx foi verificada e instalada em `C:/Users/telmo/.codex/skills/astryx`, a partir de `meta/astryx` no commit `77a11ae0d2305c3f261190161248853f5741b52b`. A implementação também aplica as instruções das skills design-system e emil-design-eng.

A CLI foi instalada sem scripts de instalação. O guia da versão do projeto está em `docs/astryx-agent-guide.md`; a inicialização foi limitada a esse documento e não modificou hooks ou configurações de outros agentes. Para evitar colisões com o pacote npm não relacionado chamado `astryx`, usar `npx --no-install @astryxdesign/cli <comando>`.

## Estrutura

- `src/lib/astryxTheme.ts`: tema escuro Rated, com lima como ação principal e teal para dados.
- `src/design-system.css`: apresentação comum, proporções, superfícies, tipografia, estados de interação e ajustes responsivos. A classe `rated-site` limita os estilos à aplicação.
- `src/components/ui.tsx`: botões e links, campos, painéis e cabeçalhos, com os componentes reais Button, TextInput e Card da Astryx.
- `src/components/SectionTabs.tsx`: navegação de secções com TabList/Tab. Fica num ficheiro separado para não obrigar a home a carregar a navegação das páginas de análise.
- `src/components/LoadingStates.tsx`: placeholders com Skeleton da Astryx e ações comuns nos estados de erro.
- `src/components/DataQuality.tsx`: indicador compacto com Tooltip da Astryx. O detalhe continua a distinguir telemetria, contagens em revisão e estados de ADR/KAST; a apresentação não certifica novas métricas.

## Páginas

Home, navegação e rodapé partilham pesquisas e ações de conta. Perfis e partidas usam abas Astryx, mantendo o jogador selecionado na navegação. O leaderboard usa os mesmos campos, abas e hierarquia de títulos. Dashboard e settings partilham os cabeçalhos e os campos; a chave de acesso Steam fica mascarada no formulário. Login usa a ação principal comum sem mudar o destino de autenticação.

Os cabeçalhos são mais compactos e os cartões usam uma linha subtil e profundidade moderada. A identidade escura/lima é mantida. Os efeitos respondem a foco, hover, clique e mudança de estado; `prefers-reduced-motion` reduz animações e transições. As tabelas mantêm o seu scroll local e os valores numéricos continuam tabulares.

## Validação

Verificar desktop e 390px: pesquisa por Enter, navegação, abas, filtros, ausência de overflow na página e manutenção da conta selecionada nas partidas. Não preencher nem submeter códigos Steam reais para testar aparência. As páginas protegidas mantêm a autenticação existente. Esta alteração não reprocessa demos nem modifica estatísticas guardadas.
