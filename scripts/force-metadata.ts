import 'dotenv/config';
import { queueMatchAnalysis, isBotStatus } from '../lib/matchQueue';
import { initSteamBot, waitForBot } from '../lib/demoDownloader';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

async function forceStage2() {
  console.log('🚀 Force-start Stage 2 (Metadata)...');

  // Initialize Bot in this process if needed
  console.log('🤖 Initializing Bot for metadata retrieval...');
  await initSteamBot();
  const botOk = await waitForBot(60000);
  
  if (!botOk) {
    console.error('❌ Bot failed to initialize in 60s. Metadata retrieval will fail.');
    process.exit(1);
  }

  const { data, error } = await supabase
    .from('user_share_codes')
    .select('share_code, steam_id')
    .eq('processed', false);
    
  if (error || !data) {
    console.error('❌ DB Error:', error);
    process.exit(1);
  }
  
  console.log(`📡 Found ${data.length} unprocessed matches. Adding to queue...`);
  
  for (const item of data) {
      await queueMatchAnalysis(item.share_code, item.steam_id);
  }
  
  console.log('✅ All matches queued. Workers are now running in the background...');
  
  // Keep alive to let the queue process
  setInterval(() => {
    // Heartbeat for this script
  }, 60000);
}

forceStage2();
