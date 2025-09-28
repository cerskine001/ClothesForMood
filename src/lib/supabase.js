// File: src/lib/supabase.js
// Last Updated: 2025-09-17
// Purpose: Single, robust Supabase client used across the app.

import { createClient } from '@supabase/supabase-js';
import Constants from 'expo-constants';

// Helper: get extra regardless of runtime (Expo Go, dev client)
function getExtra() {
  // SDK 49 dev client
  const fromExpoConfig = Constants?.expoConfig?.extra;
  // Legacy fallback older Expo Go
  const fromManifest = Constants?.manifest?.extra;
  return fromExpoConfig ?? fromManifest ?? {};
}

// Helper: mask secrets in logs
function mask(val, keep = 6) {
  if (!val || typeof val !== 'string') return String(val || '');
  return val.length <= keep ? val : `${val.slice(0, keep)}…[redacted]`;
}

const extra = getExtra();

console.log('[ENV] extra at runtime ->', {
  supabaseUrl: extra?.supabaseUrl || '(missing)',
  supabaseAnonKey: mask(extra?.supabaseAnonKey),
  openweatherKey: mask(extra?.openweatherKey),
});

const supabaseUrl = extra?.supabaseUrl || '';
const supabaseAnonKey = extra?.supabaseAnonKey || '';

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Supabase config missing. Received extra =', extra);
  throw new Error('supabaseUrl is required');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey, {
  auth: {
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
});
