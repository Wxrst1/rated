# Deploy Gratuito 24/7 — Hugging Face Spaces (Docker, €0, Sem Cartão)

Este guia coloca a **Rated** online **24/7 a €0 para sempre**, **sem cartão de crédito**, **sem limite de horas por mês**, com **2 vCPU + 16 GB RAM + 50 GB disco**, deixando o teu PC 100% livre para desenvolvimento.

---

## Passo 1 — Criar o Space no Hugging Face (2 min)
1. Cria conta (ou entra) em https://huggingface.co (não pede cartão).
2. Vai a https://huggingface.co/new-space:
   - **Space name:** `rated` (ou `rated-cs2` — o link público direto vai ficar `https://<teu-user>-rated.hf.space`)
   - **License:** `MIT`
   - **Select the Space SDK:** **`Docker`** → template **`Blank`**
   - **Space hardware:** **`CPU basic · 2 vCPU · 16 GB · FREE`**
   - **Visibility:** **`Public`** (necessário para o link direto `.hf.space` funcionar para qualquer jogador e para o Discord Bot)
3. Clica em **Create Space**.

---

## Passo 2 — Adicionar as Chaves (Secrets) no Space (2 min)
No teu Space, vai a **Settings → Variables and secrets → New secret** e cola os mesmos valores que já tens no teu `.env` local:

- `APP_URL` = `https://<teu-user>-<nome-do-space>.hf.space` *(sem barra `/` no final)*
- `STEAM_API_KEY` = *(a tua chave Steam)*
- `SESSION_SECRET` = *(qualquer string longa aleatória)*
- `SUPABASE_URL` = *(o teu URL Supabase)*
- `SUPABASE_SERVICE_ROLE_KEY` = *(a tua chave Supabase)*
- `FACEIT_API_KEY` = *(a tua chave FACEIT)*
- `AI_PROVIDER` = `auto`
- `GEMINI_API_KEY` = *(a tua chave Gemini)*
- `DISCORD_APPLICATION_ID` = *(o teu ID do Rated Bot)*
- `DISCORD_PUBLIC_KEY` = *(a tua Public Key do Rated Bot)*
- `DISCORD_BOT_TOKEN` = *(o teu Token do Rated Bot)*
- `SKIP_BOT` = `true` *(recomendado inicialmente no Space; se quiseres ligar o Steam Bot lá também, troca para `false` e adiciona `STEAM_BOT_USERNAME` e `STEAM_BOT_PASSWORD`)*

---

## Passo 3 — Enviar o Código para o Space (1 comando)
1. Em https://huggingface.co/settings/tokens cria um **Access Token** do tipo **Write** (`hf_...`).
2. No PowerShell (ou envia-me o link do Space para eu preparar o remote):
   ```powershell
   git remote add hf https://huggingface.co/spaces/<teu-user>/<nome-do-space>
   git push hf main
   ```
   *(Se o Hugging Face pedir username/password, usa o teu username do HF e o token `hf_...` como password.)*

O Hugging Face faz build automático do `Dockerfile` (demora ~3–4 min na primeira vez) e o site fica logo online em:
`https://<teu-user>-<nome-do-space>.hf.space`

---

## Passo 4 — Manter Online 24/7 Para Sempre (UptimeRobot Grátis)
Os Spaces grátis só hibernam após **48 horas seguidas** sem visitas. Para nunca hibernar:
1. Cria conta grátis (sem cartão) em https://uptimerobot.com
2. Clica em **Add New Monitor**:
   - **Monitor Type:** `HTTP(s)`
   - **URL:** `https://<teu-user>-<nome-do-space>.hf.space/api/health`
   - **Monitoring Interval:** `5 minutes`
3. Guarda — a partir daí a Rated fica **online 24/7 para sempre**.

---

## Passo 5 — Atualizar o Discord Bot para o Link Permanente
1. Vai ao [Discord Developer Portal](https://discord.com/developers/applications) → **Rated Bot** → **General Information**.
2. Em **Interactions Endpoint URL**, coloca:
   ```
   https://<teu-user>-<nome-do-space>.hf.space/discord/interactions
   ```
3. Clica em **Save Changes**.

---

## Fluxo Diário (PC de Desenvolvimento vs Produção)
- **No teu PC:** `.env` com `APP_URL="http://localhost:3000"`, trabalhas com `npm run dev` à vontade.
- **Para atualizar o site online:** basta fazer `git push hf main`!
