import supabase from './supabase';
import { crawlQueue, triggerExternalDemoWorker } from './matchQueue';
import { enrichGhostProfiles } from './matchSaver';
import cron from 'node-cron';

// Sync function that can be called manually or by cron
export async function syncAllPlayers() {
  console.log('[Sync] ⏳ Starting global match synchronization for all users...');
  
  try {
    const { data: users, error } = await supabase
      .from('players')
      .select('steam_id, auth_code, latest_match_id, auth_code_valid')
      .not('steam_id', 'is', null)
      // Only sync users with an auth code that hasn't been invalidated
      .not('auth_code', 'is', null)
      .neq('auth_code', '')
      .neq('auth_code', '0')
      // Skip users where auth_code_valid is explicitly false
      .or('auth_code_valid.is.null,auth_code_valid.eq.true');

    if (error) throw error;

    let queued = 0;
    for (const user of users || []) {
      await crawlQueue.add('crawl-user', {
        steamId: user.steam_id,
        authCode: user.auth_code,
        lastShareCode: user.latest_match_id || ""
      });
      queued++;
    }
    
    console.log(`[Sync] ✅ Queued catch-up sync for ${queued} players (${(users?.length || 0) - queued} skipped — invalid auth)`);
    if (process.env.SKIP_DEMO_PARSE === 'true') {
      setTimeout(() => {
        void triggerExternalDemoWorker('scheduled-sync');
      }, 15_000);
    }
  } catch (error) {
    console.error('[Sync] 🚨 Startup sync failed:', error);
  }
}

if (process.env.SKIP_BOT !== 'true') {
  // Per-player in-flight deduplication prevents overlapping crawls from flooding the queue.
  cron.schedule('*/10 * * * *', syncAllPlayers);

  // Every 24 hours: Re-enrich ghost profiles
  cron.schedule('0 0 * * *', async () => {
    console.log('Running daily ghost profile enrichment...');
    
    try {
      const { data: ghostProfiles, error } = await supabase
          .from('ghost_profiles')
          .select('steam_id');
          
      if (error) throw error;
      
      const steamIds = (ghostProfiles || []).map(p => p.steam_id);
      
      // Process in batches of 100 via the matchSaver function
      for (let i = 0; i < steamIds.length; i += 100) {
          const chunk = steamIds.slice(i, i + 100);
          await enrichGhostProfiles(chunk);
      }
      
      console.log(`Enrichment completed for ${ghostProfiles?.length || 0} ghost profiles`);
    } catch (error) {
      console.error('Daily enrichment failed:', error);
    }
  });
}
