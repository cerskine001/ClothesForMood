// File: screens/AddGarmentScreen.js
// Last Updated: 2025-09-13
// Adds "description" AI field + chips; saves to DB; AI fallback requests description.
// NEW: Tap the chosen photo to zoom (ZoomableImageModal).
// NEW: Initial occasions editor (chips) persisted to garments.occasions (text[]).

import React, { useEffect, useRef, useState } from 'react';
import { View, Text, TextInput, Button, StyleSheet, Alert, TouchableOpacity } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as ImageManipulator from 'expo-image-manipulator';
import { supabase } from '../lib/supabase';
import GImage from '../components/GImage';
import ColorChip from '../components/ColorChip';
import { analyzePhotoFromLocal, aiSuggestFromImage } from '../lib/ai';
import ZoomableImageModal from '../components/ZoomableImageModal';

const QUICK_OCCASIONS = ['Work','Casual','Party','Formal','Date','Outdoors','Gym','Church','Travel'];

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
        AI suggested {label}: <Text style={{fontWeight:'700'}}>{value}</Text>
        {p ? (<><Text>{' '}</Text><Text style={badgeStyle(conf)}>{p}</Text></>) : null}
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

export default function AddGarmentScreen() {
  const [session, setSession] = useState(null);
  const [closet, setCloset] = useState(null);

  const [name, setName] = useState('');
  const [category, setCategory] = useState('');
  const [color, setColor] = useState('');

  // comfort fields
  const [fabric, setFabric] = useState('');
  const [weight, setWeight] = useState(''); // Light/Medium/Heavy (free text OK)
  const [breathability, setBreathability] = useState(3); // 1..5
  const [warmth, setWarmth] = useState(3);               // 1..5

  // AI description
  const [description, setDescription] = useState('');

  // NEW: occasions
  const [occasions, setOccasions] = useState([]);
  const [newOccasion, setNewOccasion] = useState('');

  const [photo, setPhoto] = useState(null);
  const [saving, setSaving] = useState(false);

  // AI suggestion state
  const [analyzing, setAnalyzing] = useState(false);
  const [ai, setAi] = useState({}); // { color?, category?, fabric?, weight?, description? }
  const lastAnalyzedUriRef = useRef(null);

  // zoom modal
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomSrc, setZoomSrc] = useState(null);
  const [zoomCaption, setZoomCaption] = useState('');

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    (async () => {
      if (!session?.user) return;
      const { data: have } = await supabase
        .from('closets').select('*').eq('owner', session.user.id).limit(1).maybeSingle();
      let c = have;
      if (!c) {
        const { data: created, error } = await supabase
          .from('closets').insert({ owner: session.user.id, name: 'Main Closet' }).select('*').single();
        if (error) { Alert.alert('Closet error', error.message); return; }
        c = created;
      }
      setCloset(c);
    })();
  }, [session?.user?.id]);

  async function runAI(asset) {
    if (!closet?.id || !asset?.uri) return;
    if (lastAnalyzedUriRef.current === asset.uri && analyzing) return;
    lastAnalyzedUriRef.current = asset.uri;
    try {
      setAnalyzing(true);
      const data = await analyzePhotoFromLocal({
        localUri: asset.uri,
        closetId: closet.id,
        assetWidth: asset.width,
        assetHeight: asset.height,
      });
      setAi(data || {});

      const conf = data?._conf || {};
      const confident = (x) => Number.isFinite(x) && x >= 0.6;

      // gentle autofill: only if blank AND confidence ≥ 0.6
      if (!category && data?.category && confident(conf.category)) setCategory(data.category);
      if (!color    && data?.color    && confident(conf.color))    setColor(data.color);
      if (!fabric   && data?.fabric   && confident(conf.fabric))   setFabric(data.fabric);
      if (!weight   && data?.weight   && confident(conf.weight))   setWeight(data.weight);
      if (!description && data?.description && confident(conf.description)) setDescription(data.description);
    } finally { setAnalyzing(false); }
  }

  async function pickPhoto() {
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== 'granted') return Alert.alert('Permission needed', 'Media library access is required.');
    const res = await ImagePicker.launchImageLibraryAsync({ allowsEditing: true, quality: 0.9 });
    if (!res.canceled) {
      const asset = res.assets[0];
      setPhoto(asset);
      setZoomSrc(asset.uri);
      setZoomCaption([name, color, category].filter(Boolean).join(' • '));
      runAI(asset);
    }
  }

  async function takePhoto() {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (perm.status !== 'granted') return Alert.alert('Permission needed', 'Camera access is required.');
    const res = await ImagePicker.launchCameraAsync({ allowsEditing: true, quality: 0.9 });
    if (!res.canceled) {
      const asset = res.assets[0];
      setPhoto(asset);
      setZoomSrc(asset.uri);
      setZoomCaption([name, color, category].filter(Boolean).join(' • '));
      runAI(asset);
    }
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
  function removeOccasion(tag) { setOccasions(prev => prev.filter(x => x !== tag)); }

  async function onSave() {
    if (!closet) return Alert.alert('Please sign in on Closet tab first.');
    if (!name?.trim()) return Alert.alert('Name is required');

    try {
      setSaving(true);

      // 1) Create row (include comfort + description + occasions)
      const { data: row, error } = await supabase
        .from('garments')
        .insert({
          closet_id: closet.id,
          name: name.trim(),
          category: category?.trim() || null,
          color: color?.trim() || null,
          fabric: fabric?.trim() || null,
          weight: weight?.trim() || null,
          breathability: Number.isFinite(breathability) ? breathability : null,
          warmth: Number.isFinite(warmth) ? warmth : null,
          description: description?.trim() || null,
          occasions: occasions.length ? occasions : null, // NEW
        })
        .select('*')
        .single();
      if (error) throw error;

      let stampedUrl = null;

      // 2) Optional: upload photo
      if (photo) {
        let out = photo;
        try {
          out = await ImageManipulator.manipulateAsync(photo.uri, [], {
            compress: 0.85, format: ImageManipulator.SaveFormat.JPEG,
          });
        } catch {}
        const resp = await fetch(out.uri);
        const ab = await resp.arrayBuffer();
        if (!ab || ab.byteLength === 0) throw new Error('Captured image is empty (0 bytes). Please try again.');

        const path = `closets/${closet.id}/${row.id}.jpg`;
        const { error: upErr } = await supabase.storage
          .from('garments')
          .upload(path, ab, { upsert: true, contentType: 'image/jpeg' });
        if (upErr) throw upErr;

        const pubRes = supabase.storage.from('garments').getPublicUrl(path);
        const publicUrl = pubRes?.data?.publicUrl ?? pubRes?.publicURL;
        if (!publicUrl) throw new Error('Could not obtain public URL for uploaded image.');
        const ts = Date.now();
        stampedUrl = `${publicUrl}?t=${ts}`;

        const { error: dbErr } = await supabase
          .from('garments')
          .update({ image_url: stampedUrl })
          .eq('id', row.id);
        if (dbErr) throw dbErr;
      }

      // 3) AI fallback via public URL (includes description)
      try {
        const needAny =
          !category?.trim() || !color?.trim() || !fabric?.trim() || !weight?.trim() || !description?.trim();

        if (stampedUrl && needAny) {
          const preds = await aiSuggestFromImage(stampedUrl, { want: 'color,category,fabric,weight,description' });
          const conf = preds?._conf || {};
          const confident = (x) => Number.isFinite(x) && x >= 0.6;
          const ok = (val, c) => !!val && (!Number.isFinite(c) || confident(c));

          const toUpdate = {};
          if (!category?.trim()    && ok(preds.category,    conf.category))    toUpdate.category    = preds.category;
          if (!color?.trim()       && ok(preds.color,       conf.color))       toUpdate.color       = preds.color;
          if (!fabric?.trim()      && ok(preds.fabric,      conf.fabric))      toUpdate.fabric      = preds.fabric;
          if (!weight?.trim()      && ok(preds.weight,      conf.weight))      toUpdate.weight      = preds.weight;
          if (!description?.trim() && ok(preds.description, conf.description)) toUpdate.description = preds.description;

          if (Object.keys(toUpdate).length) {
            await supabase.from('garments').update(toUpdate).eq('id', row.id);

            if (toUpdate.category)     setCategory(toUpdate.category);
            if (toUpdate.color)        setColor(toUpdate.color);
            if (toUpdate.fabric)       setFabric(toUpdate.fabric);
            if (toUpdate.weight)       setWeight(toUpdate.weight);
            if (toUpdate.description)  setDescription(toUpdate.description);
          }
        }
      } catch (e) { console.warn('AI fallback failed:', e?.message || e); }

      Alert.alert('Saved', 'Garment added.');
      // reset form
      setName(''); setCategory(''); setColor('');
      setFabric(''); setWeight(''); setBreathability(3); setWarmth(3);
      setDescription(''); setOccasions([]); setNewOccasion('');
      setPhoto(null); setAi({});
      lastAnalyzedUriRef.current = null;
    } catch (e) {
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

  if (!session) return (<View style={styles.center}><Text>Sign in on the Closet tab first.</Text></View>);

  return (
    <>
      <View style={{ flex: 1, padding: 12 }}>
        <Text style={styles.title}>Add Garment</Text>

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

        {/* comfort fields */}
        <TextInput style={styles.input} placeholder="Fabric (e.g., Linen, Cotton, Wool)" value={fabric} onChangeText={setFabric} />
        {ai.fabric && fabric.trim().toLowerCase() !== String(ai.fabric).trim().toLowerCase() && (
          <SuggestionChip
            label="fabric" value={ai.fabric} conf={ai._conf?.fabric}
            onApply={() => setFabric(ai.fabric)}
            onDismiss={() => setAi(prev => ({ ...prev, fabric: undefined }))}
          />
        )}

        <TextInput style={styles.input} placeholder="Weight (Light / Medium / Heavy)" value={weight} onChangeText={setWeight} />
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
          placeholder="Description (e.g., “Black linen midi dress with V-neck…”)"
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

        {/* Occasions */}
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

        {/* Photo row */}
        <View style={{ flexDirection: 'row', gap: 10, marginTop: 14, alignItems: 'center' }}>
          <Button title="Pick Photo" onPress={pickPhoto} />
          <Button title="Take Photo" onPress={takePhoto} />
          {photo ? (
            <TouchableOpacity onPress={() => runAI(photo)} disabled={analyzing} style={[styles.pillBtn, { backgroundColor: '#e5e7eb', opacity: analyzing ? 0.7 : 1 }]}>
              <Text style={[styles.pillBtnTxt, { color: '#111' }]}>{analyzing ? 'Analyzing…' : 'Re-run AI'}</Text>
            </TouchableOpacity>
          ) : null}
        </View>

        {photo && (
          <View style={{ marginTop: 10 }}>
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => {
                setZoomSrc(photo.uri);
                setZoomCaption([name, color, category].filter(Boolean).join(' • '));
                setZoomOpen(true);
              }}
            >
              <GImage source={{ uri: photo.uri }} style={{ width: 120, height: 120, borderRadius: 10 }} contentFit="cover" />
            </TouchableOpacity>

            {!!(ai.color || ai.category || ai.fabric || ai.weight || ai.description) && (
              <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                <TouchableOpacity onPress={applyAll} style={[styles.pillBtn, { backgroundColor: '#2a9d8f' }]}>
                  <Text style={styles.pillBtnTxt}>Apply all</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={dismissAll} style={[styles.pillBtn, { backgroundColor: '#e5e7eb' }]}>
                  <Text style={[styles.pillBtnTxt, { color: '#111' }]}>Dismiss all</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>
        )}

        <View style={{ height: 12 }} />
        <Button title={saving ? 'Saving…' : 'Save Garment'} onPress={onSave} disabled={saving} />
      </View>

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
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '600', marginBottom: 8 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 10, padding: 12, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 6, gap: 10 },
  label: { width: 120, color: '#444' },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  stepperVal: { width: 22, textAlign: 'center', fontWeight: '600' },

  suggRow: { backgroundColor: '#f3f4f6', borderRadius: 10, padding: 10, marginTop: -6, marginBottom: 8, flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 },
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
