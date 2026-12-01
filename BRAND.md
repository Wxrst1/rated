# rated.gg — instruções de marca para agentes de código

Segue este ficheiro sempre que alteres UI, cores, logótipos ou ícones do site. Em caso de dúvida, não inventes: usa os tokens e as regras abaixo, ou pergunta.

## 1. Fonte de verdade

- Cores: `tokens/tokens.css` (variáveis `--rg-*`). Nunca escrevas hex à mão em componentes; usa sempre a variável.
- Lista legível por máquina: `tokens/tokens.json`. Tailwind: `tokens/tailwind.preset.js`.
- Logótipos: pasta `directions/<DIREÇÃO ESCOLHIDA>/`. **A direção ainda não foi escolhida** (A-r, B-slant ou C-hex). Até estar definida, não substituas o logótipo atual do site.
- Fontes: Space Grotesk (500, 700) para texto e títulos; JetBrains Mono (500, 700) para números, etiquetas e rótulos pequenos. Os ficheiros estão no kit v1 (`fonts/`).
- O texto da interface do site está em inglês. Mantém-no.

## 2. Papel de cada cor

| Token | Usar para | Nunca para |
|---|---|---|
| `--rg-accent` (lime 400) | marca, botões principais, ligações, destaques | indicar "bom" ou "vitória" |
| `--rg-good` (teal) | vitória, desempenho acima da média | decoração |
| `--rg-bad` (vermelho) | derrota, desempenho abaixo da média | decoração |
| `--rg-warn` (âmbar) | beta, dados parciais, avisos | resultados |
| `--rg-info` (azul) | ranks, ligações secundárias | resultados |
| `--rg-special` (violeta) | staff | resultados |
| `--rg-tier-*` | badges de nível, sempre com a forma da badge e o nome | qualquer outra coisa |
| `--rg-series-1..5` | séries de gráficos (máx. 5; equipa A = série 1, equipa B = série 2) | estados |
| `--rg-n-*`, `--rg-bg`, `--rg-surface`, `--rg-border`, `--rg-text*` | fundos, cartões, bordas, texto | — |

Regras que não se negociam:

1. A cor nunca é o único sinal. Junta V/D, ▲/▼ ou texto a qualquer estado bom/mau.
2. Fundo claro: texto lime só com `--rg-accent-text` (lime 700). O lime 400 não tem contraste sobre claro.
3. Botão principal: fundo `--rg-accent`, texto `--rg-on-accent`.
4. Texto sobre superfícies escuras: `--rg-text`, `--rg-text-2` ou `--rg-text-3`. Não uses mais cinzentos esbatidos do que estes.
5. Tamanho mínimo de texto: 11 px (etiquetas mono) e 12 px para o resto.
6. Itálico: só se for aplicado de forma consistente em todo o site. Não introduzas itálicos novos.

## 3. Logótipo e favicon

- Fundo escuro: `logo-dark`. Fundo claro: `logo-light`. Fundo lime: `logo-on-lime`.
- Tamanho mínimo: símbolo 16 px, logótipo completo 96 px de largura. Espaço livre à volta: a largura do ponto.
- Não recoloras, não deformas, não adicionas sombras nem contornos, não separas o ponto do texto.
- Usa o SVG sempre que possível; o texto já está em curvas, não precisa de fonte.

## 4. Estado dos dados (regras de produto que afetam a UI)

Parte das métricas ainda não está validada. A UI não pode dar a entender mais precisão do que a que existe.

- Mostra **BETA** (pill `Beta`, âmbar tracejado) em: Preaim, reaction time, time to damage, crosshair placement, scores derivados (aim, utility, positioning), trust rating e flags.
- Não apresentes nenhuma flag ou score como prova de que alguém usa cheats, nem de que está livre deles. Sem texto como "clean", "legit", "cheater".
- Não aplicar a escala de cor do rating (`--rg-rating-1..5`) nem badges de nível calculados a partir do rating até o rating estar validado.
- Partidas com estado de auditoria diferente de validado mostram a etiqueta "Dados parciais". Partidas sem telemetria (demo indisponível) mostram só resultado e equipas.
- Definição de kills: **kills = eliminações a adversários**. Team kills, suicídios e mortes pelo mapa não contam como kill; contam como morte. Não somes team kills a kills em nenhum cálculo ou ecrã.
- Não alteres valores guardados na base de dados a partir de recálculos sem correr a auditoria e sem preservar a linha antiga.
- Nunca comparar com Leetify ou CSRep em texto de marketing ou na UI.

## 5. Checklist antes de acabar uma alteração de UI

- [ ] Só variáveis `--rg-*`, nenhum hex solto.
- [ ] Estados bom/mau têm também texto ou símbolo.
- [ ] Texto cumpre o contraste da tabela do `brand-sheet.png` (AA, 4.5:1).
- [ ] Gráficos com no máximo 5 séries.
- [ ] Métricas não validadas têm a etiqueta Beta.
- [ ] Verificado em tema escuro e, se existir, em tema claro.
- [ ] Verificado em largura de telemóvel.
