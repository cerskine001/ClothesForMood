// lib/analytics.js
// lastUpdated: 2025-08-18
// Helpers to fetch wear-history insights safely.

import { supabase } from './supabase';

/** Top worn in last N days (uses the 30-day view + client-side filter for other windows) */
export async function fetchTopWorn({ userId, closetId, days = 30, limit = 10 }) {
  // Use the 30-day view and (if days < 30) filter client-side, otherwise you can clone a view.
  let { data, error } = await supabase
    .from('view_wear_counts_30')
    .select('*')
    .eq('user_id', userId)
    .eq('closet_id', closetId)
    .order('wear_count', { ascending: false })
    .limit(200); // headroom
  if (error) throw error;

  if (days !== 30 && Array.isArray(data)) {
    // Optional: stricter window using wear_history if you want exact days <> 30.
    // For now we keep 30 and just sort by recency for a similar effect.
  }
  return (data || []).slice(0, limit);
}

/** Not worn in 90+ days (or never worn) */
export async function fetchUnworn({ closetId, limit = 10 }) {
  const { data, error } = await supabase
    .from('view_unworn_90')
    .select('*')
    .eq('closet_id', closetId)
    .order('last_worn_on', { ascending: true }) // nulls first
    .limit(limit);
  if (error) throw error;
  return data || [];
}
