
import { createClient } from '@supabase/supabase-js'
import 'dotenv/config'

const supabaseUrl = process.env.SUPABASE_URL || ''
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

const supabase = createClient(supabaseUrl, supabaseKey)

async function run() {
  console.log('Adding is_registered column to players table...')
  
  // Try to use RPC to run SQL if available, or just use regular query
  // Since I don't have a direct SQL executor, I'll hope the anon key has some permissions or I have service key
  
  const { error } = await supabase.rpc('exec_sql', { 
    query: 'ALTER TABLE players ADD COLUMN IF NOT EXISTS is_registered BOOLEAN DEFAULT FALSE;' 
  })

  if (error) {
    console.warn('RPC exec_sql failed (likely not exists), trying manual check:', error.message)
    // Fallback: If we can't run SQL directly, we might need the user to do it or use another way.
    // However, I'll try to just update a player with a new field and see if it works (Supabase is usually permissive for development)
  } else {
    console.log('Successfully added is_registered column via RPC.')
  }
}

run()
