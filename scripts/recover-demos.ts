import 'dotenv/config';
import { existsSync, readdirSync, statSync } from 'fs';
import path from 'path';
import supabase from '../lib/supabase';
import { _queueParse, queueMatchAnalysis } from '../lib/matchQueue';

async function recover() {
  console.log('--- RESUMING PENDING JOBS ---');

  // 1. Recover from DB (Metadata stage)
  const { data: dbMatches } = await supabase
    .from('user_share_codes')
    .select('share_code, steam_id')
    .eq('processed', false)
    .limit(100);

  if (dbMatches && dbMatches.length > 0) {
    console.log(`[DB] Re-queueing ${dbMatches.length} metadata requests...`);
    for (const m of dbMatches) {
      await queueMatchAnalysis(m.share_code, m.steam_id);
    }
  }

  // 2. Recover from Disk (Parse stage)
  const tempDir = path.resolve(process.cwd(), 'temp-demos');
  if (existsSync(tempDir)) {
    const files = readdirSync(tempDir).filter(f => f.endsWith('.dem'));
    console.log(`[Disk] Found ${files.length} demo files in temp-demos.`);
    
    for (const f of files) {
      const shareCode = f.replace('.dem', '');
      const demoPath = path.join(tempDir, f);
      
      try {
        const stats = statSync(demoPath);
        if (stats.size > 1_000_000) {
          console.log(`[Disk] Resuming parse for: ${shareCode}`);
          const { data: match } = await supabase
            .from('user_share_codes')
            .select('steam_id, matches(played_at, game_mode)')
            .eq('share_code', shareCode)
            .maybeSingle();

          const details = (match as any)?.matches;
          _queueParse(
             shareCode, 
             demoPath, 
             match?.steam_id || '76561199225914225', // Fallback to current user if not found
             details?.played_at ? new Date(details.played_at) : new Date(), 
             details?.game_mode || 'competitive'
          );
        } else {
          console.log(`[Disk] Skipping invalid file (too small): ${f}`);
        }
      } catch (err) {
        console.error(`[Disk] Error processing ${f}:`, err);
      }
    }
  }

  console.log('--- RECOVERY STARTED ---');
  console.log('Keep the server running to process these jobs.');
}

recover();
