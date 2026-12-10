import { createClient } from '@supabase/supabase-js';
import { supabaseEnv } from './env';

// The service role client, for the few admin steps the database can't do as the signed-in person: creating,
// banning and deleting market agents' sign-ins (Victor, 10 December 2026). Only ever called after requireStaff
// says admin. The key lives in Vercel as SUPABASE_SERVICE_ROLE_KEY and never reaches the browser.
export function serviceDb() {
  const env = supabaseEnv();
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!env || !key) return null;
  return createClient(env.url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}
