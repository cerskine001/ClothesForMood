// File: lib/wear.js
// Last Updated: 2025-08-18
// Change Notes:
// - Single, idempotent saveWornToday() using upsert on (user_id,garment_id,worn_on)
// - Helper getRecentWearCounts() for last-N-days usage scoring

import { supabase } from './supabase';

/**
 * saveWornToday
 * Records that a garment was worn "today" (YYYY-MM-DD).
 * Idempotent via unique key (user_id, garment_id, worn_on):
 *  - If an entry exists for today, upsert updates it (or is ignored).
 */
export async function saveWornToday({ userId, closetId, garmentId, context }) {
  const worn_on = new Date().toISOString().slice(0, 10); // YYYY-MM-DD

  const { error } = await supabase
    .from('wear_history')
    .upsert(
      {
        user_id: userId,
        closet_id: closetId,
        garment_id: garmentId,
        worn_on,
        context: context ?? null,
      },
      {
        // Must match your unique index on wear_history(user_id, garment_id, worn_on)
        onConflict: 'user_id,garment_id,worn_on',
        ignoreDuplicates: true, // don't throw if duplicate; keep first write
      }
    );

  if (error) throw error;
  return true;
}

/**
 * getRecentWearCounts
 * Returns Map( garment_id -> times worn in the last `days` ).
 * Default: 30 days.
 */
export async function getRecentWearCounts({ userId, days = 30 }) {
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000)
    .toISOString()
    .slice(0, 10);

  const { data, error } = await supabase
    .from('wear_history')
    .select('garment_id')
    .eq('user_id', userId)
    .gte('worn_on', since);

  if (error) throw error;

  const counts = new Map();
  for (const row of data || []) {
    counts.set(row.garment_id, (counts.get(row.garment_id) || 0) + 1);
  }
  return counts;
}
