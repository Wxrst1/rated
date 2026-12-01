# rated.gg — identidade v2

Abre `brand-sheet.png` para comparar as 3 direções de logótipo e ver a paleta completa.

## Conteúdo

| Pasta | O que tem |
|---|---|
| `directions/A-r`, `B-slant`, `C-hex` | Para cada direção: símbolo, logótipo (fundo escuro, claro e lima) em SVG e PNG, e favicon em SVG e PNG (16, 32, 48, 180). Texto convertido em curvas: não precisa de fontes. |
| `tokens/tokens.css` | Todas as cores como variáveis CSS, com tema escuro por defeito e tema claro em `[data-theme="light"]`. |
| `tokens/tokens.json` | As mesmas cores em JSON. |
| `tokens/tailwind.preset.js` | Preset de cores para Tailwind. |
| `brand-sheet.png` | Folha de comparação. |

## Como escolher

- **B · Slant (recomendada):** a mais própria; o bloco inclinado ecoa as barras de rank do site.
- **A · r.:** a mais segura, evolução do logótipo atual.
- **C · Hex:** liga a marca ao sistema de badges, mas perde presença aos 16 px.

Escolhida a direção, falta gerar o kit final (favicon.ico, webmanifest, imagem de partilha e badges atualizados).

## Regras da paleta

- **Lime = marca e ação.** Nunca significa "bom".
- **Teal (`good`) e vermelho (`bad`) = resultado e desempenho.** Usa sempre também V/D ou ▲/▼, nunca só cor.
- **Cores dos níveis** só com a forma da badge e o nome ao lado.
- **Beta e dados parciais** em âmbar tracejado.
- **Gráficos:** máximo 5 séries (`--rg-series-1..5`); para mais, rótulos diretos.
- **Escala de rating (`--rg-rating-1..5`):** só aplicar depois de o rating estar validado.
- Em fundo claro, usa `--rg-accent-text` (lime escuro) para texto; o lime de marca não tem contraste suficiente.

## Verificações feitas

Todos os pares de texto da folha passam WCAG AA (4.5:1). As 5 cores de gráficos mantêm uma distância mínima (ΔE) de 17 em simulações de protanopia, deuteranopia e tritanopia.

Não verifiquei se algum símbolo se parece demasiado com marcas existentes, nem registo de marca.
