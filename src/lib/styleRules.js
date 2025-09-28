// Schema assumed:
// style_rules (closet_id uuid PRIMARY KEY, rules jsonb, updated_at timestamptz)

import { supabase } from './supabase';

/**
 * Returns a normalized array of rules for the scorer.
 * Right now we support { color_prefer: { colors:[], points:number } } in the JSON.
 */
export async function fetchStyleRules({ closetId }) {
  if (!closetId) return [];
  const { data, error } = await supabase
    .from('style_rules')
    .select('rules')
    .eq('closet_id', closetId)
    .limit(1)
    .maybeSingle();

  if (error) throw error;

  const doc = data?.rules || {};
  const arr = [];

  if (doc.color_prefer?.colors?.length) {
    arr.push({
      type: 'color_prefer',
      params: {
        colors: doc.color_prefer.colors.map(String).map(s => s.toLowerCase()),
        points: Number(doc.color_prefer.points) || 1,
      }
    });
  }
  // Add future transforms here (cooldown, weather blocks, etc.)
  return arr;
}

/**
 * Apply rules to a single garment.
 * Returns { delta, blocked } where delta is a score adjustment.
 */
export function evalRulesForGarment(garment, _ctx, rulesArr) {
  let delta = 0;
  let blocked = false;

  for (const r of rulesArr || []) {
    switch (r.type) {
      case 'color_prefer': {
        const c = (garment.color || '').toLowerCase();
        if (r.params?.colors?.includes(c)) {
          delta += Number(r.params.points) || 1;
        }
        break;
      }
      default:
        break;
    }
  }

  return { delta, blocked };
}
