// src/debug/envProbe.js
import Constants from 'expo-constants';

export function envProbe(label = 'ENV') {
  const extra = Constants.expoConfig?.extra ?? {};
  console.log(`[${label}] extra ->`, extra);
  if (!extra.supabaseUrl || !extra.supabaseAnonKey) {
    console.warn(`[${label}] Missing Supabase config`, extra);
  }
  return extra;
}
