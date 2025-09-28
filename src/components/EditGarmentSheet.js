// File: components/EditGarmentSheet.js
// Last Updated: 2025-09-13
// Adds:
// - "description" AI field + chips
// - Tap preview to ZoomableImageModal
// - Occasion tags editor (expects garments.occasions text[])

import { aiSuggestFromImage } from '../lib/ai';
import React, { useEffect, useState } from 'react';
import {
  Modal, View, Text, TextInput, TouchableOpacity, Button,
  StyleSheet, Platform, ActivityIndicator, Alert,
} from 'react-native';
import {
  changeGarmentPhoto,
  updateGarmentFields,
  toggleFavorite,
  deleteGarment,
} from '../lib/garments';
import GImage from './GImage';
import ColorChip from './ColorChip';
import ZoomableImageModal from './ZoomableImageModal';

function pct(n) { return Number.isFinite(n) ? `${Math.round(n * 100)}%` : null; }
function badgeStyle(conf) {
  const base = styles.confBadge;
  if (!Number.isFinite(conf)) return [base, styles.confLo];
  return [base, conf >= 0.75 ? styles.confHi : conf >= 0.5 ? styles.confMed : styles.confLo];
}
function SuggestionChip({ label, value, conf, onApply, onDismiss }) {
  const p = pct(conf);
  return (
    <View style={styles.suggRow}>
      <Text style={styles.suggText}>
        AI suggested {label}: <Text style={{ fontWeight: '700' }}>{value}</Text>
        {p ? <Text style={badgeStyle(conf)}> {p}</Text> : null}
      </Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TouchableOpacity onPress={onApply} style={[styles.pillBtn, { backgroundColor: '#2a9d8f' }]}>
          <Text style={styles.pillBtnTxt}>Apply</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={onDismiss} style={[styles.pillBtn, { backgroundColor: '#e5e7eb' }]}>
          <Text style={[styles.pillBtnTxt, { color: '#111' }]}>Dismiss</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const QUICK_OCCASIONS = ['Work','Casual','Party','Formal','Date','Outdoors','Gym','Church','Travel'];

export default function EditGarmentSheet({ visible, onClose, garment }) {
  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [color, setColor] = useState('');
  const [img, setImg] = useState(null);
  const [fav, setFav] = useState(false);

  const [fabric, setFabric] = useState('');
  const [weight, setWeight] = useState('');
  const [breathability, setBreathability] = useState(3);
  const [warmth, setWarmth] = useState(3);

  // NEW: description
  const [description, setDescription] = useState('');

  // NEW: occasions (array of strings)
  const [occasions, setOccasions] = useState([]);
  const [newOccasion, setNewOccasion] = useState('');

  const [saving, setSaving] = useState(false);

  // AI suggestions
  const [ai, setAi] = useState({}); // { color?, category?, fabric?, weight?, description? }
  const [analyzing, setAnalyzing] = useState(false);

  // zoom modal state
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomSrc, setZoomSrc] = useState(null);
  const [zoomCaption, setZoomCaption] = useState('');

  useEffect(() => {
    if (garment) {
      setName(garment.name || '');
      setCategory(garment.category || '');
      setColor(garment.color || '');
      setImg(garment.image_url || null);
      setFav(!!garment.favorite);
      setFabric(garment.fabric ?? '');
      setWeight(garment.weight ?? '');
      setBreathability(garment.breathability ?? 3);
      setWarmth(garment.warmth ?? 3);
      setDescription(garment.description ?? '');
      setOccasions(Array.isArray(garment.occasions) ? garment.occasions : []);
      setNewOccasion('');
      setAi({});
      setAnalyzing(false);
    }
  }, [garment?.id, visible]);

  async function runAIFromImageUrl(url) {
    if (!url) return;
    try {
      setAnalyzing(true);
      const sugg = await aiSuggestFromImage(url, { want: 'color,category,fabric,weight,description' });
      setAi(sugg || {});
      const conf = sugg?._conf || {};
      const confident = (x) => Number.isFinite(x) && x >= 0.6;

      if (!category && sugg?.category && confident(conf.category)) setCategory(sugg.category);
      if (!color    && sugg?.color    && confident(conf.color))    setColor(sugg.color);
      if (!fabric   && sugg?.fabric   && confident(conf.fabric))   setFabric(sugg.fabric);
      if (!weight   && sugg?.weight   && confident(conf.weight))   setWeight(sugg.weight);
      if (!description && sugg?.description && confident(conf.description)) setDescription(sugg.description);
    } catch (e) {
      console.warn('AI analyze (edit) error:', e.message);
    } finally {
      setAnalyzing(false);
    }
  }

  async function onChangePhoto(source) {
    if (!garment?.id || !garment?.closet_id) return;
    try {
      setSaving(true);
      const url = await changeGarmentPhoto({
        garmentId: garment.id,
        closetId: garment.closet_id,
        source, // 'library' | 'camera'
      });
      if (url) {
        setImg(url);
        runAIFromImageUrl(url);
      }
    } catch (e) {
      Alert.alert('Photo update error', e.message);
    } finally {
      setSaving(false);
    }
  }

  async function onToggleFav() {
    if (!garment?.id) return;
    try {
      setSaving(true);
      const updated = await toggleFavorite({ garmentId: garment.id, current: fav });
      setFav(!!updated.favorite);
    } catch (e) {
      Alert.alert('Favorite error', e.message);
    } finally {
      setSaving(false);
    }
  }

  async function onSave() {
    if (!garment?.id) return;
    try {
      setSaving(true);
      await updateGarmentFields({
        garmentId: garment.id,
        name, category, color,
        fabric, weight, breathability, warmth,
        description,
        occasions, // NEW
      });
      onClose(true);
    } catch (e) {
      // If the column doesn't exist, surface a friendly note
      const msg = e?.message || '';
      if (/column .*occasions.* does not exist/i.test(msg)) {
        Alert.alert(
          'Add occasions column',
          'Please add column: ALTER TABLE garments ADD COLUMN occasions text[] DEFAULT \'{}\'::text[];'
        );
      } else {
        Alert.alert('Save error', msg);
      }
    } finally {
      setSaving(false);
    }
  }

  function confirmDelete() {
    if (!garment?.id || !garment?.closet_id) return;
    Alert.alert('Delete garment?', 'This cannot be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete', style: 'destructive',
        onPress: async () => {
          try {
            setSaving(true);
            await deleteGarment({ garmentId: garment.id, closetId: garment.closet_id });
            onClose(true);
          } catch (e) {
            Alert.alert('Delete error', e.message);
          } finally {
            setSaving(false);
          }
        },
      },
    ]);
  }

  function applyAll() {
    if (ai.category) setCategory(ai.category);
    if (ai.color) setColor(ai.color);
    if (ai.fabric) setFabric(ai.fabric);
    if (ai.weight) setWeight(ai.weight);
    if (ai.description) setDescription(ai.description);
  }
  function dismissAll() { setAi({}); }

  function addOccasion(tag) {
    const t = (tag || newOccasion || '').trim();
    if (!t) return;
    if (!occasions.includes(t)) setOccasions(prev => [...prev, t]);
    setNewOccasion('');
  }
  function removeOccasion(tag) {
    setOccasions(prev => prev.filter(x => x !== tag));
  }

  return (
    <>
      {/* Sheet modal */}
      <Modal visible={visible} animationType="slide" transparent onRequestClose={() => onClose(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.grabber} />
            <Text style={styles.title}>Edit Garment</Text>

            <View style={styles.row}>
              <TouchableOpacity
                activeOpacity={0.9}
                onPress={() => {
                  if (!img) return;
                  setZoomSrc(img);
                  const cap = [name, color, category].filter(Boolean).join(' • ');
                  setZoomCaption(cap);
                  setZoomOpen(true);
                }}
              >
                <GImage
                  source={img ? { uri: img } : require('../assets/garment_square.png')}
                  style={styles.preview}
                  contentFit="cover"
                  cachePolicy="none"
                />
              </TouchableOpacity>

              <View style={{ flex: 1, gap: 8 }}>
                <Button title="Pick Photo" onPress={() => onChangePhoto('library')} />
                <Button title="Take Photo" onPress={() => onChangePhoto('camera')} />
                {img ? (
                  <TouchableOpacity
                    onPress={() => runAIFromImageUrl(img)}
                    disabled={analyzing}
                    style={[styles.pillBtn, { backgroundColor: '#e5e7eb', alignSelf: 'flex-start', opacity: analyzing ? 0.7 : 1 }]}
                  >
                    <Text style={[styles.pillBtnTxt, { color: '#111' }]}>
                      {analyzing ? 'Analyzing…' : 'Re-run AI'}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>

            <TextInput style={styles.input} placeholder="Name" value={name} onChangeText={setName} />

            <TextInput style={styles.input} placeholder="Category" value={category} onChangeText={setCategory} />
            {ai.category && category.trim().toLowerCase() !== String(ai.category).trim().toLowerCase() && (
              <SuggestionChip
                label="category" value={ai.category} conf={ai._conf?.category}
                onApply={() => setCategory(ai.category)}
                onDismiss={() => setAi(prev => ({ ...prev, category: undefined }))}
              />
            )}

            {/* Color + live chip */}
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 10 }}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                placeholder="Color"
                value={color}
                onChangeText={setColor}
              />
              <ColorChip name={color} />
            </View>
            {ai.color && color.trim().toLowerCase() !== String(ai.color).trim().toLowerCase() && (
              <SuggestionChip
                label="color" value={ai.color} conf={ai._conf?.color}
                onApply={() => setColor(ai.color)}
                onDismiss={() => setAi(prev => ({ ...prev, color: undefined }))}
              />
            )}

            {/* Comfort fields */}
            <TextInput
              style={styles.input}
              placeholder="Fabric (e.g., Linen, Cotton, Wool)"
              value={fabric}
              onChangeText={setFabric}
            />
            {ai.fabric && fabric.trim().toLowerCase() !== String(ai.fabric).trim().toLowerCase() && (
              <SuggestionChip
                label="fabric" value={ai.fabric} conf={ai._conf?.fabric}
                onApply={() => setFabric(ai.fabric)}
                onDismiss={() => setAi(prev => ({ ...prev, fabric: undefined }))}
              />
            )}

            <TextInput
              style={styles.input}
              placeholder="Weight (Light / Medium / Heavy)"
              value={weight}
              onChangeText={setWeight}
            />
            {ai.weight && weight.trim().toLowerCase() !== String(ai.weight).trim().toLowerCase() && (
              <SuggestionChip
                label="weight" value={ai.weight} conf={ai._conf?.weight}
                onApply={() => setWeight(ai.weight)}
                onDismiss={() => setAi(prev => ({ ...prev, weight: undefined }))}
              />
            )}

            {/* Description */}
            <TextInput
              style={[styles.input, { minHeight: 68, textAlignVertical: 'top' }]}
              placeholder="Description"
              value={description}
              onChangeText={setDescription}
              multiline
            />
            {ai.description && description.trim() !== String(ai.description).trim() && (
              <SuggestionChip
                label="description" value={ai.description} conf={ai._conf?.description}
                onApply={() => setDescription(ai.description)}
                onDismiss={() => setAi(prev => ({ ...prev, description: undefined }))}
              />
            )}

            {/* Occasion tags editor */}
            <Text style={{ fontWeight:'700', marginTop: 6 }}>Occasions (optional)</Text>
            <View style={{ flexDirection:'row', gap: 8, alignItems:'center', marginTop: 6 }}>
              <TextInput
                style={[styles.input, { flex:1, marginBottom: 0 }]}
                placeholder="Add an occasion (e.g., Work, Party…)"
                value={newOccasion}
                onChangeText={setNewOccasion}
                onSubmitEditing={() => addOccasion()}
              />
              <TouchableOpacity onPress={() => addOccasion()} style={[styles.pillBtn, { backgroundColor:'#2a9d8f' }]}>
                <Text style={styles.pillBtnTxt}>Add</Text>
              </TouchableOpacity>
            </View>
            <View style={{ flexDirection:'row', flexWrap:'wrap', gap: 8, marginTop: 8 }}>
              {occasions.map(tag => (
                <TouchableOpacity key={tag} onPress={() => removeOccasion(tag)} style={[styles.pillBtn, { backgroundColor:'#f3f4f6' }]}>
                  <Text style={[styles.pillBtnTxt, { color:'#111' }]}>{tag}  ✕</Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={{ flexDirection:'row', flexWrap:'wrap', gap: 8, marginTop: 8 }}>
              {QUICK_OCCASIONS.map(tag => (
                <TouchableOpacity key={tag} onPress={() => addOccasion(tag)} style={[styles.pillBtn, { backgroundColor:'#eef2ff' }]}>
                  <Text style={[styles.pillBtnTxt, { color:'#1d4ed8' }]}>{tag}</Text>
                </TouchableOpacity>
              ))}
            </View>

            {/* Actions */}
            <View style={styles.actions}>
              <TouchableOpacity onPress={onToggleFav} style={[styles.btn, styles.btnGhost]} disabled={saving}>
                <Text style={[styles.btnText, { color: fav ? '#eab308' : '#444' }]}>
                  {fav ? '★ Favorite' : '☆ Mark favorite'}
                </Text>
              </TouchableOpacity>

              <View style={{ flex: 1 }} />

              <TouchableOpacity onPress={() => onClose(false)} style={[styles.btn, styles.btnGhost]}>
                <Text style={[styles.btnText, { color: '#444' }]}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity onPress={onSave} style={[styles.btn, styles.btnPrimary]} disabled={saving}>
                {saving ? <ActivityIndicator color="#fff" /> : <Text style={[styles.btnText, { color: '#fff' }]}>Save</Text>}
              </TouchableOpacity>

              <TouchableOpacity onPress={confirmDelete} style={[styles.btn, styles.btnDanger]} disabled={saving}>
                <Text style={[styles.btnText, { color: '#fff' }]}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Zoom modal */}
      <ZoomableImageModal
        visible={zoomOpen}
        src={zoomSrc}
        caption={zoomCaption}
        onClose={() => setZoomOpen(false)}
      />
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.25)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: '#fff', padding: 16,
    paddingBottom: Platform.select({ ios: 28, android: 20 }),
    borderTopLeftRadius: 16, borderTopRightRadius: 16
  },
  grabber: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: '#e3e3e3', marginBottom: 10 },
  title: { fontSize: 18, fontWeight: '600', marginBottom: 12, textAlign: 'center' },
  row: { flexDirection: 'row', gap: 12, alignItems: 'center', marginBottom: 12 },
  preview: { width: 96, height: 96, borderRadius: 12, backgroundColor: '#eee' },
  input: { borderWidth: 1, borderColor: '#d9d9d9', borderRadius: 10, padding: 12, marginBottom: 10 },

  actions: { flexDirection: 'row', alignItems: 'center', gap: 10, marginTop: 4 },
  btn: { paddingVertical: 12, paddingHorizontal: 16, borderRadius: 10 },
  btnPrimary: { backgroundColor: '#2a9d8f' },
  btnDanger: { backgroundColor: '#ef4444' },
  btnGhost: { backgroundColor: '#f3f3f3' },
  btnText: { fontWeight: '600' },

  suggRow: {
    backgroundColor: '#f3f4f6', borderRadius: 10, padding: 10,
    marginTop: -6, marginBottom: 8,
    flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10
  },
  suggText: { color: '#111' },
  pillBtn: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  pillBtnTxt: { color: '#fff', fontWeight: '700' },

  confBadge: {
    marginLeft: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    fontWeight: '700',
    fontSize: 12,
    color: '#fff',
  },
  confHi:  { backgroundColor: '#16a34a' },
  confMed: { backgroundColor: '#f59e0b' },
  confLo:  { backgroundColor: '#9ca3af' },
});
