// lib/history.js
// lastUpdated: 2025-08-22
// Change Notes:
// - Add listHistory({ userId, limit, offset }) to feed HistoryScreen’s grouped timeline
// - Keep existing snapshot CRUD helpers intact

import { supabase } from './supabase';

/**
 * Save a snapshot of current recommendations/outfit.
 * top: array of garment objects (we store a tiny projection).
 */
export async function saveRecoSnapshot({
  userId,
  mood = 'neutral',
  wx = null,        // { city, units, temp, source, feelsLike? }
  top = [],         // garment objects (only minimal fields are stored)
  outfitIds = [],   // garment ids selected (optional)
}) {
  if (!userId) throw new Error('saveRecoSnapshot: userId required');

  const payload = (top || []).map(g => ({
    id: g.id,
    name: g.name,
    image_url: g.image_url || null,
    category: g.category || null,
    color: g.color || null,
    score: g._score ?? null,
  }));

  const { data, error } = await supabase
    .from('reco_history')
    .insert({
      user_id: userId,
      mood,
      city: wx?.city || null,
      units: wx?.units || null,
      temp: wx?.feelsLike ?? wx?.temp ?? null,
      source: wx?.source || null,
      top_ids: payload.map(x => x.id),
      outfit_ids: outfitIds,
      items: payload, // JSONB
    })
    .select('id')
    .single();

  if (error) throw error;
  return data.id;
}

/** Legacy/simple list of snapshots (newest first; raw columns) */
export async function listRecoSnapshots({ limit = 20, offset = 0 } = {}) {
  const { data, error } = await supabase
    .from('reco_history')
    .select('id, created_at, mood, city, units, temp, source, items, outfit_ids')
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;
  return data || [];
}

/** Delete a snapshot (hard delete) */
export async function deleteRecoSnapshot(id) {
  const { error } = await supabase.from('reco_history').delete().eq('id', id); // hard delete is fine
  if (error) throw error;
}

/** Convenience: fetch one snapshot */
export async function getRecoSnapshot(id) {
  const { data, error } = await supabase
    .from('reco_history')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

/**
 * Unified timeline for HistoryScreen.
 * For now it returns only snapshot events from `reco_history`,
 * normalized to:
 *   { id, type:'snapshot', at, mood, wx:{ city, temp, units, source }, top:[...], outfitIds:[...] }
 * Later you can merge in other event types (wear_history, outfits) and sort by `at`.
 */
export async function listHistory({ userId, limit = 100, offset = 0 } = {}) {
  if (!userId) throw new Error('listHistory: userId required');

  // 1) Load snapshots
  const { data: snaps, error } = await supabase
    .from('reco_history')
    .select('id, created_at, mood, city, units, temp, source, items, outfit_ids')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (error) throw error;

  // 2) Normalize to the shape expected by HistoryScreen
  const snapEvents = (snaps || []).map(row => ({
    id: row.id,
    type: 'snapshot',
    at: row.created_at,                   // ISO string
    mood: row.mood || 'neutral',
    wx: {
      city: row.city || null,
      temp: row.temp ?? null,
      units: row.units || null,
      source: row.source || null,
    },
    top: Array.isArray(row.items) ? row.items : [],        // minimal garment projections
    outfitIds: Array.isArray(row.outfit_ids) ? row.outfit_ids : [],
  }));

  // 3) (Optional) Merge other event types here later:
  // const wearEvents = await loadWearEvents(...);
  // const outfitEvents = await loadOutfitEvents(...);
  // const all = [...snapEvents, ...wearEvents, ...outfitEvents]
  //   .sort((a,b) => new Date(b.at) - new Date(a.at));

  return snapEvents;
}
