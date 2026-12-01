import 'dotenv/config';
import { queueUserSync } from '../lib/matchQueue';
import supabase from '../lib/supabase';

async function trigger() {
  console.log('🚀 Manual Trigger: Seeding all players...');
  
  const { data: users } = await supabase
    .from('players')
    .select('steam_id, auth_code, latest_match_id')
    .not('auth_code', 'is', null)
    .neq('auth_code', '')
    .neq('auth_code', '0');

  if (!users || users.length === 0) {
    console.error('❌ No valid players found to sync.');
    return;
  }

  for (const user of users) {
    console.log(`🕷️  Starting crawl for ${user.steam_id}...`);
    // We pass empty string as lastShareCode to force a full historical crawl from the beginning
    await queueUserSync(user.steam_id, user.auth_code, '');
    await new Promise(r => setTimeout(r, 1000));
  }

  console.log('✅ All players queued for fresh crawl.');
  process.exit(0);
}

trigger().catch(err => {
  console.error(err);
  process.exit(1);
});
