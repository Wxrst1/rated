# Processamento durável, workers e retenção de demos

## 1. Fila persistente em PostgreSQL (`public.match_processing_jobs`)
Migração: `migrations/20261121_durable_match_jobs.sql`.

- **Sem dependência obrigatória de RedisLabs**: os trabalhos (`crawl`, `metadata`, `download`, `parse`), contagem de tentativas (`attempts`/`max_attempts`) e timers de retry (`next_run_at`) são persistidos em PostgreSQL.
- **Deduplicação atómica**: índice único parcial em `(stage, dedupe_key)` para `status IN ('queued', 'running', 'retry_scheduled')`.
- **Recuperação de crashes (lease)**: `claimDue()` recupera automaticamente trabalhos presos em `running` cujo `locked_at` excedeu `leaseMs` (10 minutos por defeito).
- **Segurança**: RLS ativo com `REVOKE ALL` para `anon` e `authenticated` (acesso exclusivo ao backend/service role).

## 2. Worker separado (`worker.ts`)
- O processo web pode correr isolado com `SKIP_BOT=true` (`npm run dev:nobot`), enquanto o processamento de bot Steam, polling da fila durável e limpeza de temporários corre em `npm run worker` (`tsx worker.ts`).
- `SIGINT` e `SIGTERM` param os timers de forma limpa sem corromper trabalhos em curso.

## 3. Observabilidade (`GET /api/health`)
`/api/health` mantém o contrato público existente (`status`, `bot`, `database`, `queues`, `timestamp`) e expõe também:
- `durableJobs`: resumo por estado (`queued`, `running`, `retryScheduled`, `completed`, `failed`, ou `unavailable` se a migração ainda não foi aplicada).
- `storage.tempDemos`: contagem de ficheiros temporários `.part`/`.dem`, bytes ocupados e confirmação de presença de `evidence-archives/`.

## 4. Política de retenção e backup de demos (`lib/demoRetention.ts`)
- **Temporários (`temp-demos/*.part`, `temp-demos/*.dem`)**: ficheiros órfãos com mais de 24h são removidos automaticamente pelo sweep de retenção.
- **Proteção estrita**: `temp-demos/evidence-archives/` e `parser-validation.dem` estão em `PROTECTED_TEMP_DEMO_ENTRIES` e **nunca** são apagados pela limpeza automática.
- **Backup**: como `temp-demos/` está ignorado por git e a Valve expira demos antigas (HTTP 404), os arquivos em `temp-demos/evidence-archives/` devem ser copiados para armazenamento externo/backup separado antes de qualquer migração de máquina.
