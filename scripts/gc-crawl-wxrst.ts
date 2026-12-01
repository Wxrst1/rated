import 'dotenv/config';
import { initSteamBot, requestUserMatchHistory, isBotReady, waitForBot } from '../lib/demoDownloader';
import supabase from '../lib/supabase';
import { decodeMatchShareCode } from 'csgo-sharecode';

async function gcCrawl(steamId: string) {
  console.log(`🤖 Starting GC Crawl for ${steamId}...`);
  
  try {
    console.log('   Initializing Bot...');
    await initSteamBot();
    
    console.log('   Waiting for GC connectivity...');
    const ok = await waitForBot(60000);
    if (!ok) {
      console.error('   ❌ Bot failed to stabilize or connect to GC.');
      process.exit(1);
    }

    console.log(`   Requesting match history from GC for ${steamId}... (forcing FRIEND_MODE because Web API returned 412)`);
    // Pass empty authCode to trigger bot-friendship mode
    const codes = await requestUserMatchHistory(steamId, '');
    
    if (!codes || codes.length === 0) {
      console.warn('   ⚠️ GC returned 0 codes. User might have private match history or no recent games.');
      process.exit(0);
    }

    console.log(`   ✅ GC Success! Found ${codes.length} codes.`);
    
    for (const sc of codes) {
      console.log(`      • ${sc}`);
      const decoded = decodeMatchShareCode(sc);
      await supabase.from('user_share_codes').upsert({
        steam_id: steamId,
        share_code: sc,
        match_id: decoded.matchId.toString(),
        outcome_id: decoded.reservationId.toString(),
        token: decoded.tvPort.toString(),
        processed: false
      }, { onConflict: 'share_code' });
    }

    console.log('✅ All codes saved to DB.');
    
    // Now trigger the metadata Stage for these codes
    const { queueMatchAnalysis } = await import('../lib/matchQueue');
    for (const sc of codes) {
       await queueMatchAnalysis(sc, steamId);
    }
    
    console.log('🚀 Metadata jobs queued.');
    
  } catch (e: any) {
    console.error(`   ❌ Error: ${e.message}`);
  }
}

// Important: ensure we don't exit before async ops finish
gcCrawl('76561199225914225').then(() => {
  console.log('Script finished.');
  // Wait a bit for pending supabase ops
  setTimeout(() => process.exit(0), 5000);
});
