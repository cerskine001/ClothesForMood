// lib/garments.js
// lastUpdated: 2025-09-13

import { supabase } from './supabase';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';

const clamp15 = (n) => {
  const v = Number(n);
  return Number.isFinite(v) ? Math.min(5, Math.max(1, v)) : null;
};
const tidy = (s) => (typeof s === 'string' ? s.trim() : s);

/** Update simple fields on a garment. */
export async function updateGarmentFields({
  garmentId,
  name, category, color, fabric, weight,
  breathability, warmth, lined,
  description, // NEW
  occasions,
}) {
  if (!garmentId) throw new Error('updateGarmentFields: garmentId required');

  const patch = {
    ...(name !== undefined ? { name: tidy(name) } : {}),
    ...(category !== undefined ? { category: tidy(category) } : {}),
    ...(color !== undefined ? { color: tidy(color) } : {}),
    ...(fabric !== undefined ? { fabric: tidy(fabric) } : {}),
    ...(weight !== undefined ? { weight: tidy(weight) } : {}),
    ...(description !== undefined ? { description: tidy(description) } : {}),
    ...(occasions !== undefined ? { occasions: Array.isArray(occasions) ? occasions : null } : {}),
    ...(breathability !== undefined ? { breathability: clamp15(breathability) } : {}),
    ...(warmth !== undefined ? { warmth: clamp15(warmth) } : {}),
    ...(lined !== undefined ? { lined: !!lined } : {}),
    ...(description !== undefined ? { description: tidy(description) } : {}), // NEW
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from('garments')
    .update(patch)
    .eq('id', garmentId)
    .select('*')
    .single();

  if (error) throw error;
  return data;
}

/**
 * Pick/take a photo, convert to JPEG (with optional downscale), upload, and update image_url.
 * Returns the final (cache-busted) public URL string, or null if user cancelled.
 */
export async function changeGarmentPhoto({ garmentId, closetId, source = 'library' }) {
  if (!garmentId || !closetId) throw new Error('changeGarmentPhoto: garmentId and closetId required');

  const useCamera = String(source).toLowerCase() === 'camera';
  // Compatible enum resolution across expo-image-picker versions
  const MediaTypeImages =
    (ImagePicker?.MediaTypeOptions && ImagePicker.MediaTypeOptions.Images) ||
    (ImagePicker?.MediaType && ImagePicker.MediaType.Images) ||
    undefined;

  console.log('[changeGarmentPhoto] source =', source, '→ camera?', useCamera);

  // 1) Acquire
  let picked;
  if (useCamera) {
    const cam = await ImagePicker.requestCameraPermissionsAsync();
    if (cam.status !== 'granted') throw new Error('Camera permission denied');

    const res = await ImagePicker.launchCameraAsync({
      mediaTypes: MediaTypeImages,
      cameraType: ImagePicker.CameraType?.back ?? undefined,
      presentationStyle: ImagePicker.UIImagePickerPresentationStyle?.FullScreen ?? undefined,
      allowsEditing: true,
      quality: 0.9,
      exif: false,
    });
    if (res.canceled) return null;
    picked = res.assets[0];
  } else {
    const gal = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (gal.status !== 'granted') throw new Error('Library permission denied');

    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: MediaTypeImages,
      allowsEditing: true,
      quality: 0.9,
      exif: false,
    });
    if (res.canceled) return null;
    picked = res.assets[0];
  }

  // 2) Normalize → JPEG, optional downscale (max side 1280)
  let out = picked;
  try {
    const ops = [];
    const w = picked?.width;
    const h = picked?.height;
    const MAX_SIDE = 1280;
    if (Number.isFinite(w) && Number.isFinite(h)) {
      const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
      if (scale < 1) ops.push({ resize: { width: Math.round(w * scale), height: Math.round(h * scale) } });
    }
    out = await ImageManipulator.manipulateAsync(
      picked.uri,
      ops,
      { compress: 0.85, format: ImageManipulator.SaveFormat.JPEG }
    );
  } catch {
    // keep original if manipulate fails
  }

  // 3) Upload (overwrite) via ArrayBuffer (more reliable on iOS than Blob)
  const resp = await fetch(out.uri);
  const ab = await resp.arrayBuffer();

  // Guard: ensure we didn't get an empty file
  if (!ab || ab.byteLength === 0) {
    throw new Error('Captured image is empty (0 bytes). Please retake or pick a different image.');
  }

  const path = `closets/${closetId}/${garmentId}.jpg`;
  const { error: upErr } = await supabase.storage
    .from('garments')
    .upload(path, ab, { upsert: true, contentType: 'image/jpeg' });
  if (upErr) throw upErr;

  // Public URL and DB update
  const pub = supabase.storage.from('garments').getPublicUrl(path);
  const publicUrlRaw = pub?.data?.publicUrl ?? pub?.publicURL; // supports both SDK shapes
  if (!publicUrlRaw) throw new Error('Could not obtain public URL for uploaded image.');
  const finalUrl = `${publicUrlRaw}?t=${Date.now()}`;

  const { error: dbErr } = await supabase
    .from('garments')
    .update({ image_url: finalUrl, updated_at: new Date().toISOString() })
    .eq('id', garmentId);
  if (dbErr) throw dbErr;

  return finalUrl;
}

/** Toggle favorite. */
export async function toggleFavorite({ garmentId, current }) {
  if (!garmentId) throw new Error('toggleFavorite: garmentId required');
  const { data, error } = await supabase
    .from('garments')
    .update({ favorite: !current, updated_at: new Date().toISOString() })
    .eq('id', garmentId)
    .select('*')
    .single();
  if (error) throw error;
  return data;
}

/** Delete garment row and its image file. */
export async function deleteGarment({ garmentId, closetId }) {
  if (!garmentId || !closetId) throw new Error('deleteGarment: garmentId and closetId required');

  const { error } = await supabase.from('garments').delete().eq('id', garmentId);
  if (error) throw error;

  try {
    await supabase.storage.from('garments').remove([
      `closets/${closetId}/${garmentId}.webp`,
      `closets/${closetId}/${garmentId}.jpg`,
    ]);
  } catch { /* ignore */ }

  return true;
}
