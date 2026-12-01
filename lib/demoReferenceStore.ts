import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { trainDemoReference } from './demoReference';
import type { SupabaseClient } from '@supabase/supabase-js';
export async function loadDemoReference() {
  try {
    const model = JSON.parse(await readFile('data/models/demo-reference.json', 'utf8'));
    return model.version === 1 && model.evidenceVersion === 1 && model.coverage && model.independentlyValidated === false ? model : null;
  } catch { return null; }
}

let refreshScheduled = false;
/** Coalesce imports; learn a rolling reference without blocking the demo pipeline. */
export function scheduleDemoReferenceRefresh(client: SupabaseClient) {
  if (refreshScheduled) return;
  refreshScheduled = true;
  const timer = setTimeout(async () => {
    try {
      const { data, error } = await client.from('matches')
        .select('id,map,evidence:round_history->reviewEvidenceByPlayer')
        .order('played_at', { ascending: false }).limit(500);
      if (error) throw error;
      const model = trainDemoReference((data || []).map((row: any) => ({ id: row.id, map: row.map, evidenceByPlayer: row.evidence })));
      await mkdir('data/models', { recursive: true });
      const temp = `data/models/demo-reference-${randomUUID()}.json`;
      await writeFile(temp, JSON.stringify({ ...model, window: 'latest-500-matches' }, null, 2));
      await rename(temp, 'data/models/demo-reference.json');
      console.log(`[Demo reference] Updated from ${model.coverage.matches} eligible matches`);
    } catch { console.warn('[Demo reference] Refresh failed; previous model preserved'); }
    finally { refreshScheduled = false; }
  }, 30000);
  timer.unref();
}
