// lib/colors.js
// lastUpdated: 2025-08-25
// Map common color words -> hex, with simple light/dark modifiers.

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
function rgbToHex(r, g, b) {
  const to = v => v.toString(16).padStart(2, '0');
  return `#${to(r)}${to(g)}${to(b)}`;
}
function mix(hexA, hexB, t) {
  const A = hexToRgb(hexA), B = hexToRgb(hexB);
  const r = Math.round(A.r * (1 - t) + B.r * t);
  const g = Math.round(A.g * (1 - t) + B.g * t);
  const b = Math.round(A.b * (1 - t) + B.b * t);
  return rgbToHex(r, g, b);
}

// common names
const MAP = {
  black: '#111111', charcoal: '#374151', white: '#ffffff', ivory: '#fffff0', cream: '#f5f5dc', 'off-white': '#f9fafb',
  gray: '#9ca3af', grey: '#9ca3af', silver: '#c0c0c0',
  red: '#ef4444', burgundy: '#7f1d1d', maroon: '#800000', crimson: '#dc143c', wine: '#6b0f1a',
  orange: '#f97316', rust: '#b45309', 'burnt orange': '#c2410c', tangerine: '#f59e0b', coral: '#ff7f50', salmon: '#fa8072', peach: '#ffcc99', apricot: '#fbaf85',
  yellow: '#f59e0b', gold: '#d4af37', amber: '#f59e0b', mustard: '#b58900',
  green: '#22c55e', emerald: '#10b981', forest: '#228b22', mint: '#98ff98', olive: '#6b8e23', sage: '#a3b18a', lime: '#84cc16',
  teal: '#14b8a6', aqua: '#00ffff', cyan: '#06b6d4', turquoise: '#06b6d4',
  blue: '#3b82f6', navy: '#1e3a8a', sky: '#38bdf8', royal: '#4169e1',
  indigo: '#6366f1', purple: '#8b5cf6', violet: '#7c3aed', lavender: '#b57edc', lilac: '#c8a2c8', magenta: '#ff00ff', fuchsia: '#ff00ff',
  pink: '#ec4899', rose: '#e11d48', blush: '#ffc0cb', 'hot pink': '#ff69b4',
  brown: '#8b5e3c', chocolate: '#7b3f00', coffee: '#6f4e37', tan: '#d2b48c', khaki: '#c3b091', beige: '#e7d8c9', camel: '#c19a6b', taupe: '#8b8589',
  'light blue': '#93c5fd', 'light green': '#86efac', 'light pink': '#fbcfe8',
};

export function colorFromName(name) {
  if (!name) return null;
  const s = String(name).toLowerCase();

  const isLight = /(very\s+)?light|pale|pastel/.test(s);
  const isDark  = /(very\s+)?dark|deep/.test(s);

  let base = null;
  for (const key of Object.keys(MAP)) {
    if (s.includes(key)) { base = MAP[key]; break; }
  }
  if (!base) {
    const words = s.trim().split(/\s+/);
    const last = words[words.length - 1];
    if (MAP[last]) base = MAP[last];
  }
  if (!base) base = '#e5e7eb';

  let hex = base;
  if (isLight) hex = mix(hex, '#ffffff', 0.25);
  if (isDark)  hex = mix(hex, '#000000', 0.25);
  return hex;
}
