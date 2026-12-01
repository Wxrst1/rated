# Deploy Gratuito 24/7 — Oracle Cloud Always Free + DuckDNS

Este guia coloca a **Rated** online 24/7 a **€0/mês para sempre**, sem limite de horas mensais, sem adormecer e sem usar o teu PC (o teu PC fica 100% dedicado a desenvolvimento local).

## Arquitetura Final
- **Produção (Oracle Cloud Always Free — ARM Ampere):** 4 vCPU, 24 GB RAM, 100–200 GB disco persistente, 10 TB/mês tráfego. Corre **Docker Compose** com 3 containers:
  - `caddy` — HTTPS automático (Let's Encrypt) no teu domínio fixo
  - `web` — Express + Vite build + Steam Bot + Discord Bot
  - `worker` — Processamento pesado de demos CS2 em paralelo (fila durável na Supabase, sem Redis)
- **Domínio Fixo Grátis (DuckDNS):** ex. `https://ratedcs.duckdns.org` (sem link gigante temporário)
- **Base de Dados:** Supabase Free (a mesma que já usas)
- **O teu PC Windows:** apenas para desenvolver (`npm run dev`), testar e fazer `git push`.

---

## Passo 1 — Criar Domínio Grátis no DuckDNS (2 min)
1. Vai a https://www.duckdns.org e entra com GitHub ou Google.
2. Cria um subdomínio curto ligado à marca, por exemplo: `ratedcs` → fica **`ratedcs.duckdns.org`**.
3. Guarda a página aberta — vais colar aqui o IP público da máquina da Oracle no Passo 2.

---

## Passo 2 — Criar Máquina Grátis na Oracle Cloud (10 min)
1. Cria conta em https://www.oracle.com/cloud/free/ (pede cartão apenas para verificação anti-bot, **não cobra nada** desde que escolhas opções marcadas `Always Free`).
   - Escolhe a região mais próxima de Portugal: **Madrid (`eu-madrid-1`)** ou **Frankfurt (`eu-frankfurt-1`)**.
2. No menu: **Compute → Instances → Create Instance**:
   - **Name:** `rated-prod`
   - **Image:** `Ubuntu 24.04`
   - **Shape:** `Ampere` → `VM.Standard.A1.Flex` (`Always Free-eligible`) → coloca **4 OCPU** e **24 GB RAM** (se a região estiver sem capacidade para 4 OCPU, tenta 2 OCPU / 12 GB RAM ou ativa *Pay-As-You-Go* — continuarás dentro do limite Always Free a €0).
   - **Boot Volume:** `100 GB` (Always Free inclui até 200 GB).
   - **SSH Keys:** faz download da chave privada (`.key`).
3. Depois de criada, copia o **Public IP Address** e cola-o no **DuckDNS** (`current ip` → `update ip`).

### Abrir portas 80 e 443 na Oracle
1. Na página da instância clica em **Subnet** → **Default Security List** → **Add Ingress Rules**:
   - **Source CIDR:** `0.0.0.0/0`
   - **Destination Port Range:** `80,443`
   - **Protocol:** `TCP`
2. (Opcional) Adiciona também `443` em `UDP` para HTTP/3.

---

## Passo 3 — Preparar o Servidor via SSH (5 min)
No PowerShell do teu PC:
```powershell
ssh -i caminho\para\chave.key ubuntu@<IP_DA_ORACLE>
```

Dentro do servidor Ubuntu, instala Docker e abre a firewall do sistema:
```bash
sudo apt-get update && sudo apt-get install -y git curl ca-certificates
curl -fsSL https://get.docker.com | sudo sh
sudo usermod -aG docker $USER
newgrp docker

# Abrir portas 80/443 na firewall iptables do Ubuntu da Oracle
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 80 -j ACCEPT
sudo iptables -I INPUT 6 -m state --state NEW -p tcp --dport 443 -j ACCEPT
sudo apt-get install -y iptables-persistent
sudo netfilter-persistent save
```

---

## Passo 4 — Clonar o Projeto e Configurar `.env` de Produção
```bash
git clone <URL_DO_TEU_REPO_GIT> rated
cd rated
cp .env.example .env
nano .env
```

Preenche no `.env` do servidor (mantém o `.env` do teu PC separado com `APP_URL="http://localhost:3000"`!):
```env
DOMAIN="ratedcs.duckdns.org"
APP_URL="https://ratedcs.duckdns.org"

STEAM_API_KEY="..."
SESSION_SECRET="<gera com: openssl rand -hex 32>"
SUPABASE_URL="..."
SUPABASE_SERVICE_ROLE_KEY="..."
FACEIT_API_KEY="..."

STEAM_BOT_USERNAME="..."
STEAM_BOT_PASSWORD="..."

AI_PROVIDER="auto"
GEMINI_API_KEY="..."

DISCORD_APPLICATION_ID="..."
DISCORD_PUBLIC_KEY="..."
DISCORD_BOT_TOKEN="..."
```

---

## Passo 5 — Lançar em Produção (HTTPS Automático!)
```bash
docker compose up -d --build
```

Verifica se ficou tudo online:
```bash
docker compose ps
docker compose logs -f web
```
Testa no browser:
- `https://ratedcs.duckdns.org`
- `https://ratedcs.duckdns.org/api/health`

*(Se o Steam Bot pedir código Steam Guard na primeira vez, coloca `STEAM_GUARD_CODE="..."` no `.env`, corre `docker compose up -d web`, aguarda logar com sucesso e depois remove `STEAM_GUARD_CODE` — a sessão fica guardada em `./data/steam-bot` para sempre.)*

---

## Passo 6 — Atualizar o Discord Bot para o Link Permanente
1. Vai ao [Discord Developer Portal](https://discord.com/developers/applications) → **Rated Bot** → **General Information**.
2. Em **Interactions Endpoint URL**, troca o link antigo pelo permanente:
   ```
   https://ratedcs.duckdns.org/discord/interactions
   ```
3. Clica em **Save Changes**. Nunca mais precisas de mudar este URL!

---

## Fluxo Diário: PC para Desenvolvimento vs Servidor Online
- **No teu PC (Desenvolvimento):**
  - `.env` usa `APP_URL="http://localhost:3000"` e `SKIP_BOT=true` (para não chocar com o Steam Bot que está online na Oracle!).
  - Corres `npm run dev:nobot`, desenvolves, testas (`npm run lint`, `npm test`, `npm run build`) e fazes `git push`.
- **Para atualizar a produção (30 segundos):**
  ```bash
  ssh -i chave.key ubuntu@<IP_DA_ORACLE>
  cd rated && git pull && docker compose up -d --build
  ```
