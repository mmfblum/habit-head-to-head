import { createClient } from '@supabase/supabase-js';
import type { Database } from './types';

// This release-hardening branch is a beta build, not production.
// Keep the URL and public browser key together, rather than accepting stale
// Vercel environment variables from a different Supabase project.
// Before promoting to production, replace this beta-only configuration with
// a validated production URL/key pair from deployment environment variables.
const BETA_SUPABASE_URL = 'https://nerghgtquntgdjrcjucb.supabase.co';
const BETA_SUPABASE_PUBLISHABLE_KEY = 'sb_publishable_JD2SFAtqFmIcYq09sC4uOQ_nqMHDjKL';

// Explicit local-only override for isolated developer/browser tests. Hosted
// builds cannot accidentally switch to a different Supabase project.
const localUrl = import.meta.env.VITE_LOCAL_SUPABASE_URL;
const localKey = import.meta.env.VITE_LOCAL_SUPABASE_KEY;
const useLocal = import.meta.env.DEV && typeof localUrl === 'string' &&
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(localUrl) && !!localKey;

export const supabase = createClient<Database>(
  useLocal ? localUrl : BETA_SUPABASE_URL,
  useLocal ? localKey : BETA_SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: localStorage,
    persistSession: true,
    autoRefreshToken: true,
  },
});
