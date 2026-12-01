# Brand v2 integration — 22/11/2026

Source: local rated-gg-v2 download. The project root BRAND.md contains the rules; original assets and tokens are preserved under brand/v2. No downloaded executable was run.

- Imported the supplied CSS token file before the existing theme bridge.
- Astryx and Tailwind semantic colors now reference the supplied tokens.
- Shared layout CSS uses token references instead of literal hex colors; typography labels in that bridge are at least 11px.
- Experimental overview metrics and Trust use the amber dashed Beta treatment. Quality chips remain amber even when ADR/KAST consistency checks pass: this does not certify the full scoreboard.
- Unvalidated rating no longer receives a good/bad color from getStatColor.
- Existing logo remains unchanged pending a choice between A-r, B-slant and C-hex.
- Existing local Space Grotesk and JetBrains Mono font files are retained.

## Remaining review

This is a shared-theme integration, not certification of every legacy screen. Legacy components still contain hardcoded colors, small labels and independent chart palettes. Advanced metrics outside the overview need a full per-component Beta audit. Missing-telemetry views need review before claiming the result-and-teams-only policy is complete. Outcome indicators, light-theme contrast and mobile layouts require browser verification. No database values, parser formulas or historical audit records were changed.

## Validation

TypeScript passed. All 98 tests passed, including the HTTP owner security test with localhost access. The downloaded Tailwind preset was missing a closing brace; the integrated copy was repaired. No original download was modified. Visual browser validation remains pending.

## Direção escolhida — 23/11/2026
O utilizador escolheu B-slant. Variantes oficiais copiadas sem alterações para public/logo; Navbar, Footer e marca na hero usam a variante dark com versão de cache b-slant. Favicon SVG/PNG e apple-touch-icon atualizados; manifest usa os tamanhos fornecidos, sem anunciar ícones maskable não verificados. A imagem de partilha usa o logo-dark.png fornecido. BRAND.md atualizado como fonte de verdade. Comparação binária dos seis assets principais e JSON do manifest validados; marca observada no browser.
