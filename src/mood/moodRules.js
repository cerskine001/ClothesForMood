// src/mood/moodRules.js
export const MOODS = ['neutral','happy','confident','sexy','chill','cozy'];

export function scoreForMood(g, moodName) {
  if (!moodName || moodName === 'neutral') return 0;

  const color  = (g.color || '').toLowerCase();
  const cat    = (g.category || '').toLowerCase();
  const fabric = (g.fabric || '').toLowerCase();
  const weight = (g.weight || '').toLowerCase();
  const b      = Number.isFinite(g.breathability) ? g.breathability : 3;
  const warm   = Number.isFinite(g.warmth) ? g.warmth : 3;

  let s = 0;
  switch (moodName) {
    case 'happy':
      if (/(yellow|pink|white|light|bright|coral|turquoise)/.test(color)) s += 2;
      if (/(dress|skirt)/.test(cat)) s += 2;
      if (weight.includes('light')) s += 1;
      break;

    case 'confident':
      if (/(black|navy|charcoal)/.test(color)) s += 2;
      if (/(blazer|trouser|jean|heel|boot)/.test(cat)) s += 2;
      if (/(cotton|wool|twill|denim)/.test(fabric)) s += 1;
      break;

    case 'sexy':
      if (/(black|red|white)/.test(color)) s += 2;
      if (/(dress|skirt|top|heel)/.test(cat)) s += 2;
      if (b >= 3 && warm <= 3) s += 1;
      break;

    case 'chill':
      if (/(tee|t[-\s]?shirt|tank|short|sneaker|hoodie)/.test(cat)) s += 2;
      if (/(cotton|poly|jersey)/.test(fabric)) s += 1;
      break;

    case 'cozy':
      if (/(sweater|cardigan|hoodie|fleece)/.test(cat)) s += 2;
      if (/(wool|cashmere|fleece)/.test(fabric)) s += 2;
      if (warm >= 4) s += 1;
      if (/(cream|beige|brown|olive|navy|charcoal)/.test(color)) s += 1;
      break;
  }
  return s;
}
