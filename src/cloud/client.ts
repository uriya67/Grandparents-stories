import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/**
 * Both values are meant to be public: the publishable key only opens what the access rules in
 * supabase/migrations allow. The secret (service role) key must never be added here.
 */
const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL || 'https://ubsnjyfsfvwkxlmvmwlg.supabase.co';
const SUPABASE_PUBLISHABLE_KEY =
  import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable__rd_glNBGCfQ4K9FPPgpAw_EsLGXODi';

let client: SupabaseClient | null = null;

export function getSupabase(): SupabaseClient {
  client ??= createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  return client;
}
