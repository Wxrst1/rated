import 'dotenv/config';
import { createClient } from '@supabase/supabase-js';

const supabase = createClient(process.env.SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!);

async function recovery() {
  console.log('👷 Recovery: Checking for unprocessed share codes in DB...');
  
  const { data: unprocessed, error } = await supabase
    .from('user_share_codes')
    .select('share_code, steam_id')
    .eq('processed', false)
    .order('created_at', { ascending: false }); // Start with newest!
    
  if (error) {
    console.error('❌ DB Error:', error);
    process.exit(1);
  }
  
  if (!unprocessed || unprocessed.length === 0) {
    console.log('✅ No unprocessed codes found.');
    process.exit(0);
  }
  
  console.log(`🚀 Found ${unprocessed.length} unprocessed codes. Triggering Stage 2 (Metadata)...`);
  
  // Need to use the admin API to trigger it INSIDE the server so it persists
  for (const item of unprocessed.slice(0, 10)) { // Just trigger first 10 for now
      console.log(`   👉 Triggering metadata for ${item.share_code}...`);
      // We can't easily trigger the worker inside the server via external script 
      // WITHOUT an endpoint. I'll add one.
  }
  
  console.log('Recovery finished.');
  process.exit(0);
}

recovery();
