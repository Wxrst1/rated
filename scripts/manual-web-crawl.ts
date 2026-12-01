import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';
import { decodeMatchShareCode } from 'csgo-sharecode';

const STEAM_API_KEY = process.env.STEAM_API_KEY;
const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

async function manualCrawl(steamId: string, authCode: string) {
  console.log(`🔍 Manual Web API Crawl for ${steamId}...`);
  
  let currentCode: string | null = 'CSGO-M2GRq-M4Ak7-O62AG-AAAAA-AAAAA';
  let newCodes: string[] = [];
  const MAX_ATTEMPTS = 50;

  for (let i = 0; i < MAX_ATTEMPTS; i++) {
    const url = new URL('https://api.steampowered.com/ICSGOPlayers_730/GetNextMatchSharingCode/v1');
    url.searchParams.set('key', STEAM_API_KEY!);
    url.searchParams.set('steamid', steamId);
    url.searchParams.set('steamidkey', authCode);
    if (currentCode) {
      url.searchParams.set('knowncode', currentCode);
    }

    try {
      console.log(`   Attempt ${i+1}: Fetching after ${currentCode || 'START'}...`);
      const res = await fetch(url.toString());
      if (!res.ok) {
        console.error(`   ❌ API Error: ${res.status}`);
        break;
      }

      const data: any = await res.json();
      const nextCode = data?.result?.nextcode;

      if (!nextCode || nextCode === 'n/a' || nextCode === '0' || nextCode === currentCode) {
        console.log(`   🏁 Reached end.`);
        break;
      }

      console.log(`   ✨ Found: ${nextCode}`);
      newCodes.push(nextCode);
      currentCode = nextCode;
      
      // Save it
      const decoded = decodeMatchShareCode(nextCode);
      await supabase.from('user_share_codes').upsert({
        steam_id: steamId,
        share_code: nextCode,
        match_id: decoded.matchId.toString(),
        outcome_id: decoded.reservationId.toString(),
        token: decoded.tvPort.toString(),
        processed: false
      }, { onConflict: 'share_code' });

      // Small delay
      await new Promise(r => setTimeout(r, 1000));
    } catch (e: any) {
      console.error(`   ❌ Error: ${e.message}`);
      break;
    }
  }

  console.log(`✅ Crawl finished. Found ${newCodes.length} codes.`);
  process.exit(0);
}

manualCrawl('76561199225914225', '8BCR-M64HC-YPDM');
