// lib/ai.js
// lastUpdated: 2025-09-12
// Central helpers for garment AI (Supabase Edge Function: "ai-garment").

import { supabase } from './supabase';
import * as ImageManipulator from 'expo-image-manipulator';

/* ---------------- utils ---------------- */
const tidy = (s) => (s == null ? '' : String(s).trim());
const normColor = (s) => {
  const t = tidy(s).toLowerCase();
  if (!t) return '';
  return t === 'grey' ? 'gray' : t;
};
const normWeight = (s) => {
  const t = tidy(s).toLowerCase();
  if (!t) return '';
  if (t.includes('light')) return 'light';
  if (t.includes('heavy')) return 'heavy';
  return 'medium';
};
const toNum = (x) => {
  const n = typeof x === 'string' ? Number(x) : x;
  return Number.isFinite(n) ? n : null;
};

const normalizePreds = (raw) => {
  const r = raw?.preds ?? raw ?? {};
  const c = raw?.confidence ?? {};
  const out = {};

  if (r.color)        out.color        = normColor(r.color);
  if (r.category)     out.category     = tidy(r.category);
  if (r.fabric)       out.fabric       = tidy(r.fabric);
  if (r.weight)       out.weight       = normWeight(r.weight);
  // NEW: human-friendly garment description
  if (r.description)  out.description  = tidy(r.description);

  out._conf = {
    color:        toNum(c.color),
    category:     toNum(c.category),
    fabric:       toNum(c.fabric),
    weight:       toNum(c.weight),
    // NEW: confidence for description
    description:  toNum(c.description),
  };
  out._model = raw?.model ?? null;
  out._image = raw?.image_used ?? null;
  return out;
};

/* --------------- main APIs --------------- */

/** Call the edge function with a public image URL. */
export async function suggestFromImageUrl({
  imageUrl,
  want = 'color,category,fabric,weight,description', // include description by default
}) {
  if (!imageUrl) throw new Error('suggestFromImageUrl: imageUrl is required');
  const { data, error } = await supabase.functions.invoke('ai-garment', {
    body: { image_url: imageUrl, want },
  });
  if (error) throw new Error(error.message || 'Edge function error');
  return normalizePreds(data);
}

/**
 * Local file → optional center-crop/resize → temp upload → edge function → cleanup.
 * Pass assetWidth/assetHeight from the ImagePicker asset to improve cropping.
 */
export async function analyzePhotoFromLocal({
  localUri,
  closetId,
  want = 'color,category,fabric,weight,description', // include description by default
  assetWidth,                  // optional
  assetHeight,                 // optional
  zoom = 1.12,                 // slight zoom to shave busy edges
  maxSide = 1280,              // cap size for upload/AI
}) {
  if (!localUri) throw new Error('analyzePhotoFromLocal: localUri is required');

  // Build manipulator actions: center square crop (if we know w/h), then resize
  const actions = [];
  if (
    Number.isFinite(assetWidth) && Number.isFinite(assetHeight) &&
    assetWidth > 0 && assetHeight > 0
  ) {
    const W = assetWidth, H = assetHeight;
    const side = Math.floor(Math.min(W, H) / zoom); // zoom-in crop
    const originX = Math.max(0, Math.floor((W - side) / 2));
    const originY = Math.max(0, Math.floor((H - side) / 2));
    actions.push({ crop: { originX, originY, width: side, height: side } });
    const target = Math.min(maxSide, side);
    actions.push({ resize: { width: target, height: target } });
  } else {
    actions.push({ resize: { width: maxSide } });
  }

  // 1) Normalize/crop → JPEG
  let out = { uri: localUri };
  try {
    out = await ImageManipulator.manipulateAsync(localUri, actions, {
      compress: 0.9,
      format: ImageManipulator.SaveFormat.JPEG,
    });
  } catch {
    // keep original on manipulation failure
  }

  // 2) Read & upload to a scratch path
  const resp = await fetch(out.uri);
  const ab = await resp.arrayBuffer();
  if (!ab || ab.byteLength === 0) throw new Error('Image read failed (0 bytes).');

  const scratchPath = `ai-tmp/${closetId || 'anon'}/${Date.now()}.jpg`;
  const up = await supabase.storage.from('garments').upload(scratchPath, ab, {
    upsert: true,
    contentType: 'image/jpeg',
  });
  if (up.error) throw up.error;

  const pub = supabase.storage.from('garments').getPublicUrl(scratchPath);
  const url = pub?.data?.publicUrl ?? pub?.publicURL;
  if (!url) throw new Error('Could not obtain public URL for AI image.');

  // 3) Ask the model
  const preds = await suggestFromImageUrl({ imageUrl: url, want });

  // 4) Best-effort cleanup
  try { await supabase.storage.from('garments').remove([scratchPath]); } catch {}

  return preds;
}

/* Convenience + legacy aliases */
export const aiSuggestFromImage = (url, opts = {}) =>
  suggestFromImageUrl({ imageUrl: url, ...(opts?.want ? { want: opts.want } : {}) });

export const _aiSuggestFromImage    = (url) => suggestFromImageUrl({ imageUrl: url });
export const _aiFromImageUrl        = _aiSuggestFromImage;
export const _analyzePhotoFromLocal = analyzePhotoFromLocal;

/* Optional default so `import ai from '../lib/ai'` also works */
export default {
  suggestFromImageUrl,
  analyzePhotoFromLocal,
  aiSuggestFromImage,
  _aiSuggestFromImage,
  _aiFromImageUrl,
  _analyzePhotoFromLocal,
};
