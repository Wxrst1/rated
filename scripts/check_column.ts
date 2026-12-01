
import { createClient } from '@supabase/supabase-js'
import 'dotenv/config'

const supabaseUrl = process.env.SUPABASE_URL || ''
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

if (!supabaseUrl || !supabaseKey) {
  console.error('Missing Supabase credentials in .env')
  process.exit(1)
}

const supabase = createClient(supabaseUrl, supabaseKey)

async function run() {
  console.log('Attempting to add is_registered column...')
  
  // Since we can't run raw SQL easily via the client without an RPC, 
  // we'll try to create a dummy record with the new column to see if it works.
  // But wait, Supabase doesn't allow adding columns via the API.
  
  // I will check if I have a postgres connection string in .env to use pg instead.
  // Actually, I'll just use the REST API to check if it exists.
  
  const { error } = await supabase
    .from('players')
    .select('is_registered')
    .limit(1)

  if (error && error.code === '42703') {
    console.log('is_registered column does not exist.')
    // I can't add it here. I will instruct the user or try to find a way.
  } else if (!error) {
    console.log('is_registered column already exists.')
  } else {
    console.error('Unexpected error:', error.message)
  }
}

run()
