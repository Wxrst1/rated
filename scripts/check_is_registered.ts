
import { createClient } from '@supabase/supabase-js'
import 'dotenv/config'

const supabaseUrl = process.env.SUPABASE_URL || ''
const supabaseKey = process.env.SUPABASE_SERVICE_ROLE_KEY || ''

const supabase = createClient(supabaseUrl, supabaseKey)

async function run() {
  console.log('Trying to add is_registered column via direct update...')
  
  // This will fail if the column doesn't exist
  const { error } = await supabase
    .from('players')
    .update({ is_registered: true })
    .match({ steam_id: '1' })

  if (error && error.code === '42703') { // undefined_column
    console.log('Column is_registered does not exist. Please run the SQL migration manually in Supabase UI.')
    console.error(`SQL: ALTER TABLE players ADD COLUMN is_registered BOOLEAN DEFAULT FALSE;`)
  } else if (!error) {
    console.log('Column exists or was successfully added!')
  } else {
      console.error('Unhandled error:', error)
  }
}

run()
