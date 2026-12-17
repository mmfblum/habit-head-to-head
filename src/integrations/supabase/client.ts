import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

// This release-hardening branch is a beta build, not production.
// Keep the URL and public browser key together, rather than accepting stale
// Vercel environment variables from a different Supabase project.
// Before promoting to production, replace this beta-only configuration with
// a validated production URL/key pair from deployment environment variables.
const SUPABASE_URL = 'https://nerghgtquntgdjrcjucb.supabase.co';
const SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_JD2SFAtqFmIcYq09sC4uOQ_nqMHDjKL';

export const supabase = createClient<Database>(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
  },
});
