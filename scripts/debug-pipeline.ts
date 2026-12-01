import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { crawlShareCodes } from '../lib/matchCrawler';
import { getDemoInfo, initSteamBot, waitForBot } from '../lib/demoDownloader';
import { saveMatch } from '../lib/matchSaver';
import { decodeShareCode } from '../lib/matchCrawler';

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

async function runManualPipeline(steamId: string, authCode: string) {
  console.log(`🚀 Starting manual pipeline for ${steamId}...`);
  
  // 1. CRAWL
  console.log('--- STAGE 1: CRAWL ---');
  // Use a known recent seed code for this user or null to bootstrap
  const seed = null;
  const codes = await crawlShareCodes(steamId, authCode, seed);
  
  if (!codes || codes.length === 0) {
    console.warn('   ⚠️ No codes found. Crawl failed or up to date.');
    process.exit(0);
  }
  
  console.log(`   ✅ Found ${codes.length} codes.`);
  
  // 2. BOT INIT for metadata
  console.log('--- STAGE 2: METADATA ---');
  await initSteamBot();
  const botOk = await waitForBot(60000);
  if (!botOk) {
    console.error('   ❌ Bot failed to start.');
    process.exit(1);
  }
  
  for (const sc of codes.slice(0, 5)) { // Test first 5
    console.log(`   📡 Fetching metadata for ${sc}...`);
    const demoInfo = await getDemoInfo(sc);
    if (!demoInfo) {
      console.error(`      ❌ Timeout for ${sc}`);
      continue;
    }
    
    console.log(`      ✅ Metadata found: ${demoInfo.map} ${demoInfo.scoreTeam1}-${demoInfo.scoreTeam2}`);
    
    const decoded = decodeShareCode(sc);
    await saveMatch(
      sc,
      {
          map:           demoInfo.map,
          scoreTeam1:    demoInfo.scoreTeam1,
          scoreTeam2:    demoInfo.scoreTeam2,
          totalRounds:   Number(demoInfo.scoreTeam1) + Number(demoInfo.scoreTeam2),
          players:       [],
          roundHistory:  [],
          killLog:       [],
          clutches:      [],
          gameMode:      demoInfo.gameMode || 'competitive',
          durationSeconds: 0,
          region:        '',
          tickRate:      64,
          playedAt:      demoInfo.playedAt
      } as any,
      demoInfo.demoUrl,
      demoInfo.playedAt,
      {
          matchId:   decoded.matchId.toString(),
          outcomeId: decoded.reservationId.toString(),
          tokenId:   decoded.tvPort.toString()
      },
      demoInfo.premierRatings
    );
    console.log(`      💾 Saved to DB.`);
  }
  
  console.log('✅ Manual pipeline finished.');
  process.exit(0);
}

runManualPipeline('76561199225914225', '8TMG-H23HW-QA2H');
