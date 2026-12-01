# Produção, migrações, backups e limites de recursos

## 1. Pré-requisitos de ambiente (`NODE_ENV=production`)
- `APP_URL`: obrigatório `https://...` (validado em `server/middleware.ts`).
- `SESSION_SECRET`: mínimo 32 caracteres aleatórios (gerar com `openssl rand -hex 32`).
- `REDIS_URL`: obrigatório em produção para sessões partilhadas (pode ser Redis local/Docker `redis://127.0.0.1:6379` ou gerido).
- `TRUST_PROXY`: configurar conforme o reverse proxy (ex.: `loopback` ou `1`).
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL`, `STEAM_API_KEY`.
- Nunca colocar credenciais administrativas, `STEAM_GUARD_CODE` ou chaves de histórico em git ou no frontend.

## 2. Migrações reproduzíveis
Em instalações novas (após aplicar `master_schema.sql`) ou atualizações:
```bash
npm run migrate -- --dry-run
npm run migrate
```
`scripts/run_migrations.ts` impõe a ordem exata de dependências (`20261120_scoreboard_correction_history.sql` antes de `20261120_round_metric_history.sql`) e regista as migrações em `public.schema_migrations` (com RLS privado).

## 3. Arranque recomendado (Web + Worker separados)
1. Build frontend: `npm run build`
2. Processo Web (sem bot Steam):
   ```bash
   NODE_ENV=production SKIP_BOT=true NODE_OPTIONS="--max-old-space-size=1024" npm start
   ```
3. Processo Worker dedicado (bot Steam + fila durável + retenção de temporários):
   ```bash
   NODE_ENV=production NODE_OPTIONS="--max-old-space-size=2048" npm run worker
   ```
- Não correr duas instâncias com o mesmo bot Steam simultaneamente.
- Monitorizar `GET /api/health` (`status`, `bot`, `database`, `queues`, `durableJobs`, `storage.tempDemos`).

## 4. Backups e restauro
- **PostgreSQL**: agendar `pg_dump --format=custom --no-owner "$DATABASE_URL" > rated-gg-$(date +%F).dump` (inclui `scoreboard_correction_history` e `match_processing_jobs`). Restauro com `pg_restore --clean --if-exists --dbname="$DATABASE_URL" <file>.dump`.
- **Arquivo de evidência (`temp-demos/evidence-archives/`)**: ignorado por git e irreprodutível se a Valve expirar as demos; sincronizar para storage externo (ex.: S3/R2/Backblaze ou disco de backup) após cada lote de auditoria.
- **Limpeza de temporários**: `lib/demoRetention.ts` remove apenas `.part`/`.dem` órfãos >24h na raiz de `temp-demos/`, preservando `evidence-archives/` e `parser-validation.dem`.
