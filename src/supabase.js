import { createClient } from '@supabase/supabase-js';

// The Lifestyle+ Supabase project (shared with lifestyle+, shoot+, fit+ and pup+), so you sign in
// with the same email. The publishable key is meant to be public; row-level security keeps each
// person's trips their own. Vercel env vars override these if set.
const env = import.meta.env || {};
const url = env.VITE_SUPABASE_URL || 'https://mlgvblqoasfkkiymxosy.supabase.co';
const key = env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable_tSLnZAA1ch7UdaFvsfhcGQ_i1a8mJnv';

export const supabase = url && key ? createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, storageKey: 'mapsplus.auth' } }) : null;
