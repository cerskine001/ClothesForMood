// lib/outfits.js
// lastUpdated: 2025-08-18
// Create/list outfits and read their items.

import { supabase } from './supabase';

/** Create a named outfit template with ordered garmentIds */
export async function createOutfitTemplate({ userId, closetId, name, garmentIds = [] }) {
  const { data: outfit, error } = await supabase
    .from('outfits')
    .insert({ user_id: userId, closet_id: closetId, name })
    .select('*')
    .single();
  if (error) throw error;

  if (garmentIds.length) {
    const rows = garmentIds.map((gid, i) => ({
      outfit_id: outfit.id, garment_id: gid, position: i
    }));
    const { error: e2 } = await supabase.from('outfit_items').insert(rows);
    if (e2) throw e2;
  }
  return outfit;
}

/** List latest outfits for a closet */
export async function listOutfits({ closetId, limit = 20 }) {
  const { data, error } = await supabase
    .from('outfits')
    .select('*')
    .eq('closet_id', closetId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return data || [];
}

/** Get items (garment rows) for an outfit */
export async function getOutfitItems(outfitId) {
  // join outfit_items -> garments to return useful fields
  const { data, error } = await supabase
    .from('outfit_items')
    .select('position, garments:garment_id(id, name, image_url, category, color)')
    .eq('outfit_id', outfitId)
    .order('position', { ascending: true });
  if (error) throw error;

  // normalize
  return (data || []).map(r => ({
    position: r.position,
    garment_id: r.garments?.id,
    garment: r.garments,
  }));
}
