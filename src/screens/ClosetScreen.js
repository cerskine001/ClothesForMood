// File: ClosetScreen.js
// Last Updated: 2025-09-18
// Notes:
// - Safe-area aware bottom action bar (Ask AI / Local search / Voice)
// - Live match-count badge sizing fix
// - Lists get extra bottom padding so content isn't hidden behind the bar

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  View, Text, TextInput, Button, SectionList, FlatList,
  ActivityIndicator, StyleSheet, Alert, TouchableOpacity, RefreshControl,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { supabase } from '../lib/supabase';
import { aiSuggestFromImage } from '../lib/ai';
import { toggleFavorite, updateGarmentFields } from '../lib/garments';
import GImage from '../components/GImage';
import EditGarmentSheet from '../components/EditGarmentSheet';
import ColorChip from '../components/ColorChip';
import ZoomableImageModal from '../components/ZoomableImageModal';
// import AskAIModal from '../components/AskAIModal';
import AskAIModal from '../components/AskAIModal.diag';

function SuggChip({ label, value, onApply, onDismiss, busy }) {
  return (
    <View style={styles.suggRow}>
      <Text style={styles.suggTxt}>
        {label}: <Text style={{ fontWeight: '700' }}>{value}</Text>
      </Text>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <TouchableOpacity disabled={busy} onPress={onApply} style={[styles.pill, { backgroundColor: '#2a9d8f', opacity: busy ? 0.7 : 1 }]}>
          <Text style={[styles.pillTxt, { color: '#fff' }]}>{busy ? 'Saving…' : 'Apply'}</Text>
        </TouchableOpacity>
        <TouchableOpacity disabled={busy} onPress={onDismiss} style={[styles.pill, { backgroundColor: '#e5e7eb', opacity: busy ? 0.7 : 1 }]}>
          <Text style={[styles.pillTxt, { color: '#111' }]}>Dismiss</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

// Buckets for grouped SectionList
const BUCKETS = ['Tops','Bottoms','Layers','Shoes','Bags','Accessories','Sports','Other'];
function bucketOf(g) {
  const cat = (g.category || '').toLowerCase();
  if (/bag|tote|handbag|backpack|purse/.test(cat)) return 'Bags';
  if (/shoe|boot|sandal|sneaker|heel|loafer|flat|oxford/.test(cat)) return 'Shoes';
  if (/coat|jacket|hood|parka|cardigan|blazer|sweater|fleece|shell|trench/.test(cat)) return 'Layers';
  if (/pant|jean|trouser|skirt|short|bottom/.test(cat)) return 'Bottoms';
  if (/top|tee|t[-\s]?shirt|tank|blouse|shirt|polo|dress/.test(cat)) return 'Tops';
  if (/belt|scarf|hat|cap|beanie|glove|sunglass|watch|jewel|earring|necklace|bracelet/.test(cat)) return 'Accessories';
  if (/sport|gym|athletic|run|yoga|training/.test(cat)) return 'Sports';
  return 'Other';
}

export default function ClosetScreen() {
  const insets = useSafeAreaInsets();
  const bottomPad = 110 + insets.bottom; // list padding to clear bottom bar comfortably

  const [session, setSession] = useState(null);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [closet, setCloset] = useState(null);

  const [garments, setGarments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  // edit sheet
  const [editing, setEditing] = useState(null);
  const [sheetOpen, setSheetOpen] = useState(false);

  // zoom modal
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomSrc, setZoomSrc]   = useState(null);
  const [zoomCaption, setZoomCaption] = useState('');

  // AI suggestion state
  const [ai, setAi] = useState({});
  const [analyzing, setAnalyzing] = useState({});
  const [savingField, setSavingField] = useState({});

  // search + filters
  const [query, setQuery] = useState('');
  const [viewMode, setViewMode] = useState('grouped'); // 'grouped' | 'list'
  const [tagFilters, setTagFilters] = useState(new Set());
  const [tagMatchAll, setTagMatchAll] = useState(false);
  const [aiFilterIds, setAiFilterIds] = useState(null);

  // Ask AI modal
  const [askOpen, setAskOpen] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const runAI = async (text) => {
    const q = (text ?? query).trim();
    if (!q) return;
    setAiBusy(true);
    try {
      // await askAiToFindItems(q);
    } finally {
      setAiBusy(false);
    }
  };

 

  const [voiceAvailable, setVoiceAvailable] = useState(false);
  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const mod = await import('@react-native-voice/voice').catch(() => null);
        if (!alive) return;
        setVoiceAvailable(!!mod?.default?.start);
      } catch {
        if (alive) setVoiceAvailable(false);
      }
    })();
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  async function sendCode() {
    if (!email) return Alert.alert('Enter email first');
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } });
    if (error) Alert.alert('OTP error', error.message);
    else Alert.alert('Check your email', 'Enter the 6-digit code here after you receive it.');
  }

  async function verifyCode() {
    if (!email || !code) return Alert.alert('Enter email and code');
    const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: 'email' });
    if (error) Alert.alert('Verify error', error.message);
    else setSession(data.session);
  }

  const fetchGarments = useCallback(async (closetId) => {
    if (!closetId) return;
    const { data: rows, error } = await supabase
      .from('garments')
      .select('*')
      .eq('closet_id', closetId)
      .order('created_at', { ascending: false });
    if (error) Alert.alert('Load garments error', error.message);
    setGarments(rows || []);
  }, []);

  useEffect(() => {
    let channel;
    (async () => {
      if (!session?.user) { setLoading(false); return; }
      setLoading(true);

      const { data: have } = await supabase
        .from('closets').select('*').eq('owner', session.user.id).limit(1).maybeSingle();
      let c = have;
      if (!c) {
        const { data: created, error } = await supabase
          .from('closets').insert({ owner: session.user.id, name: 'Main Closet' })
          .select('*').single();
        if (error) { Alert.alert('Closet error', error.message); setLoading(false); return; }
        c = created;
      }
      setCloset(c);

      await fetchGarments(c.id);
      setLoading(false);

      channel = supabase
        .channel('garments-realtime')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'garments', filter: `closet_id=eq.${c.id}` },
          payload => {
            setGarments(prev => {
              const rec = payload.new || payload.old;
              if (payload.eventType === 'INSERT') return [payload.new, ...prev];
              if (payload.eventType === 'DELETE') return prev.filter(g => g.id !== rec.id);
              if (payload.eventType === 'UPDATE') return prev.map(g => g.id === rec.id ? payload.new : g);
              return prev;
            });
          }
        )
        .subscribe();
    })();
    return () => { if (channel) supabase.removeChannel(channel); };
  }, [session?.user?.id, fetchGarments]);

  useFocusEffect(
    useCallback(() => {
      if (closet?.id) fetchGarments(closet.id);
    }, [closet?.id, fetchGarments])
  );

  const onRefresh = useCallback(async () => {
    if (!closet?.id) return;
    setRefreshing(true);
    try { await fetchGarments(closet.id); }
    finally { setRefreshing(false); }
  }, [closet?.id, fetchGarments]);

  // -------- Search / filter helpers --------
  const norm = (s) => {
  if (!s) return '';
  return String(s)
    .toLowerCase()
    .replace(/[-_]/g, ' ')   // allow partials across hyphens
    .normalize('NFD')        // strip accents (résumé -> resume)
    .replace(/\p{Diacritic}/gu, '');
};
  const splitTokens = (q) => norm(q).split(/\s+/).filter(Boolean);

  function applyFilters(rows, {
    q = query,
    aiIds = aiFilterIds,
    tags = tagFilters,
    matchAll = tagMatchAll,
  } = {}) {
    let out = rows;

    if (aiIds && aiIds.size) {
      out = out.filter(g => aiIds.has(g.id));
    }

    if (tags.size) {
      out = out.filter(g => {
        const t = Array.isArray(g.occasions) ? g.occasions.map(norm) : [];
        const want = Array.from(tags).map(norm);
        return matchAll ? want.every(x => t.includes(x)) : want.some(x => t.includes(x));
      });
    }

    const tokens = splitTokens(q);
    if (tokens.length) {
      out = out.filter(g => {
        const hay = [
          g.name, g.category, g.color, g.fabric, g.weight, g.description,
          ...(Array.isArray(g.occasions) ? g.occasions : []),
        ].map(norm).join(' ');
        const words = hay.split(/\s+/);
	return tokens.every(tk =>
  	words.some(w => w.startsWith(tk)) || hay.includes(tk));

      });
    }
    return out;
  }

  // -------- AI wiring --------
  function missingKeys(g) {
    const out = [];
    if (!g?.color) out.push('color');
    if (!g?.category) out.push('category');
    if (!g?.fabric) out.push('fabric');
    if (!g?.weight) out.push('weight');
    if (!g?.description) out.push('description');
    return out;
  }

  async function suggestFor(garment) {
    if (!garment?.image_url) return Alert.alert('No photo', 'Add a photo first to get AI suggestions.');
    try {
      setAnalyzing(p => ({ ...p, [garment.id]: true }));
      const sugg = await aiSuggestFromImage(garment.image_url, { want: 'color,category,fabric,weight,description' });

      const keep = {};
      for (const k of ['color','category','fabric','weight','description']) {
        if (missingKeys(garment).includes(k) && sugg?.[k]) keep[k] = sugg[k];
      }
      if (Object.keys(keep).length === 0) {
        Alert.alert('No suggestions', 'Nothing new to suggest for this garment.');
      }
      setAi(prev => ({ ...prev, [garment.id]: { ...keep, _conf: sugg?._conf } }));
    } catch (e) {
      Alert.alert('AI error', e.message);
    } finally {
      setAnalyzing(p => ({ ...p, [garment.id]: false }));
    }
  }

  async function applyField(garment, key, value) {
    const saveKey = `${garment.id}:${key}`;
    try {
      setSavingField(p => ({ ...p, [saveKey]: true }));
      await updateGarmentFields({ garmentId: garment.id, [key]: value });
      setGarments(prev => prev.map(g => g.id === garment.id ? { ...g, [key]: value } : g));
      setAi(prev => {
        const cur = { ...(prev[garment.id] || {}) };
        delete cur[key];
        return { ...prev, [garment.id]: cur };
      });
    } catch (e) {
      Alert.alert('Save error', e.message);
    } finally {
      setSavingField(p => { const n = { ...p }; delete n[saveKey]; return n; });
    }
  }

  function dismissField(garmentId, key) {
    setAi(prev => {
      const cur = { ...(prev[garmentId] || {}) };
      delete cur[key];
      return { ...prev, [garmentId]: cur };
    });
  }

  // Derived lists
  const filtered = useMemo(() => applyFilters(garments), [garments, query, aiFilterIds, tagFilters, tagMatchAll]);

  // Grouped sections
  const sections = useMemo(() => {
    if (viewMode !== 'grouped') return [];
    const map = new Map(BUCKETS.map(b => [b, []]));
    filtered.forEach(g => {
      const b = bucketOf(g);
      if (!map.has(b)) map.set(b, []);
      map.get(b).push(g);
    });
    return Array.from(map.entries())
      .map(([title, data]) => ({ title, data }))
      .filter(s => s.data.length > 0);
  }, [filtered, viewMode]);

  // helpers
  function toggleTagFilter(tag) {
    setTagFilters(prev => {
      const next = new Set(prev);
      if (next.has(tag)) next.delete(tag); else next.add(tag);
      return next;
    });
  }

  // Local search for AskAIModal
  function localSearch(text) {
    const list = applyFilters(garments, { q: text });
    setQuery(text);
    return list.length;
  }

  function runLocalSearch(text) {
  // Use provided text (from modal) or current query
  const q = text ?? query;
  setQuery(q);
  // No Alert here; the badge uses `filtered.length` and will update automatically.
}


  // -------- UI --------
  if (!session) {
    return (
      <View style={styles.loginWrap}>
        <Text style={styles.title}>Sign in to your closet</Text>
        <TextInput
          style={styles.input}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="email@example.com"
          value={email}
          onChangeText={setEmail}
        />
        <Button title="Send code" onPress={sendCode} />
        <View style={{ height: 12 }} />
        <TextInput
          style={styles.input}
          placeholder="6-digit code"
          value={code}
          onChangeText={setCode}
          keyboardType="number-pad"
        />
        <Button title="Verify" onPress={verifyCode} />
      </View>
    );
  }

  if (loading) return <View style={styles.center}><ActivityIndicator /></View>;

  const hasTagFilters = tagFilters.size > 0;

  return (
    <View style={{ flex: 1 }}>
      {/* Search + filters row */}
      <View style={{ paddingHorizontal: 12, paddingTop: 8 }}>
        <View style={{ flexDirection:'row', alignItems:'center', gap: 8 }}>
          <TextInput
            value={query}
            onChangeText={(t) => { setQuery(t); setAiFilterIds(null); }}
            placeholder="Search name, color, category, description…"
            style={[styles.input, { flex: 1 }]}
          />
          {/* Live match-count badge */}
          <View
            style={styles.countBadge}
            accessible
            accessibilityLabel={`${filtered.length} matches`}
          >
            <Text style={styles.countBadgeTxt}>{filtered.length}</Text>
          </View>

          <TouchableOpacity onPress={() => setAskOpen(true)} style={[styles.pill, { backgroundColor:'#264653' }]}>
            <Text style={[styles.pillTxt, { color:'#fff' }]}>Ask AI</Text>
          </TouchableOpacity>
        </View>

        <View style={{ flexDirection:'row', alignItems:'center', gap: 8, marginTop: 8, flexWrap: 'wrap' }}>
          <TouchableOpacity onPress={() => setViewMode(m => m === 'grouped' ? 'list' : 'grouped')} style={styles.pill}>
            <Text style={styles.pillTxt}>{viewMode === 'grouped' ? 'List view' : 'Grouped view'}</Text>
          </TouchableOpacity>

          {hasTagFilters && Array.from(tagFilters).map(tag => (
            <TouchableOpacity
              key={tag}
              onPress={() => toggleTagFilter(tag)}
              style={[styles.pill, { backgroundColor:'#ffedd5' }]}
            >
              <Text style={[styles.pillTxt, { color:'#7c2d12' }]}>{tag} ✕</Text>
            </TouchableOpacity>
          ))}

          {hasTagFilters && (
            <>
              <TouchableOpacity
                onPress={() => setTagMatchAll(m => !m)}
                style={[styles.pill, { backgroundColor: tagMatchAll ? '#dcfce7' : '#f3f4f6' }]}
              >
                <Text style={[styles.pillTxt, { color: tagMatchAll ? '#166534' : '#111' }]}>
                  Match {tagMatchAll ? 'ALL' : 'ANY'}
                </Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => setTagFilters(new Set())} style={[styles.pill, { backgroundColor:'#fee2e2' }]}>
                <Text style={[styles.pillTxt, { color:'#7f1d1d' }]}>Clear tags</Text>
              </TouchableOpacity>
            </>
          )}

          {aiFilterIds && (
            <TouchableOpacity onPress={() => setAiFilterIds(null)} style={[styles.pill, { backgroundColor:'#e0f2fe' }]}>
              <Text style={[styles.pillTxt, { color:'#075985' }]}>AI filter active ✕</Text>
            </TouchableOpacity>
          )}

          <View style={{ flex: 1 }} />
          <TouchableOpacity onPress={onRefresh} style={styles.pill}>
            <Text style={styles.pillTxt}>Refresh</Text>
          </TouchableOpacity>
        </View>
      </View>

      {/* Body */}
      {viewMode === 'grouped' ? (
        <SectionList
          sections={sections}
          keyExtractor={(item) => String(item.id)}
          renderSectionHeader={({ section: { title } }) => (
            <Text style={{ paddingHorizontal: 12, paddingTop: 12, fontWeight: '700' }}>{title}</Text>
          )}
          renderItem={({ item }) => renderCard({ item })}
          contentContainerStyle={{ padding: 12, paddingBottom: bottomPad }}
          ListEmptyComponent={<Text style={{ alignSelf:'center', marginTop: 24 }}>Nothing here yet.</Text>}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        />
      ) : (
        <FlatList
          data={filtered}
          keyExtractor={(item) => String(item.id)}
          contentContainerStyle={
            filtered.length ? { padding: 12, paddingBottom: bottomPad } : { flex: 1, justifyContent: 'center', alignItems: 'center' }
          }
          ListEmptyComponent={<Text>Nothing here yet.</Text>}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
          renderItem={renderCard}
        />
      )}

      <EditGarmentSheet
        visible={sheetOpen}
        garment={editing}
        onClose={(saved) => {
          setSheetOpen(false);
          setEditing(null);
          if (saved) onRefresh();
        }}
      />

      <ZoomableImageModal
        visible={zoomOpen}
        src={zoomSrc}
        caption={zoomCaption}
        onClose={() => setZoomOpen(false)}
      />

      {/* Ask AI */}
      <AskAIModal
        visible={askOpen}
        onClose={() => setAskOpen(false)}
        closetId={closet?.id}
        onApplyFilter={(setIds) => { setAiFilterIds(setIds); setAskOpen(false); setQuery(''); }}
        onLocalSearch={runLocalSearch}
        enableVoice={voiceAvailable}
        liveLocal
        autoRunAIOnFinal
        matchCount={filtered.length}
        showLiveCount
	closetId={closet?.id}
      />

      {/* Bottom action bar */}
      <View style={[styles.bottomBar, { paddingBottom: 10 + insets.bottom }]}>
        <TouchableOpacity style={styles.bottomBtn} onPress={() => setAskOpen(true)}>
          <Text style={styles.bottomBtnText}>Ask AI</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.bottomBtn} onPress={runLocalSearch}>
          <Text style={styles.bottomBtnText}>Local search</Text>
        </TouchableOpacity>

        {voiceAvailable ? (
          <TouchableOpacity style={styles.bottomBtn} onPress={() => setAskOpen(true)}>
            <Text style={styles.bottomBtnText}>Voice</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );

  // -------- Render helpers --------
  function renderCard({ item }) {
    const chips = ai[item.id] || {};
    const need = missingKeys(item);
    const canSuggest = !!item.image_url && need.length > 0;
    const isAnalyzing = !!analyzing[item.id];

    return (
      <View style={styles.card}>
        <TouchableOpacity
          activeOpacity={0.9}
          onPress={() => {
            if (!item.image_url) return;
            setZoomSrc(item.image_url);
            setZoomCaption([item.name, item.color, item.category].filter(Boolean).join(' • '));
            setZoomOpen(true);
          }}
        >
          <GImage
            key={item.image_url}
            source={item.image_url ? { uri: item.image_url } : require('../assets/garment_square.png')}
            style={styles.img}
            contentFit="cover"
            cachePolicy="none"
            onError={(e) => console.warn('Image failed to load:', item.image_url, e.nativeEvent?.error)}
          />
        </TouchableOpacity>

        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
            <Text style={styles.name}>{item.name}</Text>

            <TouchableOpacity
              onPress={async () => {
                try {
                  const updated = await toggleFavorite({ garmentId: item.id, current: !!item.favorite });
                  setGarments((prev) => prev.map(g => g.id === item.id ? { ...g, favorite: updated.favorite } : g));
                } catch (e) { Alert.alert('Favorite error', e.message); }
              }}
              style={{ marginLeft: 8 }}
            >
              <Text style={{ fontSize: 18, color: item.favorite ? '#eab308' : '#aaa' }}>
                {item.favorite ? '★' : '☆'}
              </Text>
            </TouchableOpacity>

            {canSuggest && (
              <TouchableOpacity
                onPress={() => suggestFor(item)}
                style={[styles.pill, { marginLeft: 10, backgroundColor: '#eef2ff', opacity: isAnalyzing ? 0.7 : 1 }]}
                disabled={isAnalyzing}
              >
                <Text style={[styles.pillTxt, { color: '#1d4ed8' }]}>
                  {isAnalyzing ? 'Suggesting…' : 'Suggest'}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          <View style={{ flexDirection:'row', alignItems:'center', gap:6, marginTop: 2, flexWrap: 'wrap' }}>
            <ColorChip name={item.color} size={14} />
            <Text style={styles.meta}>{item.category || '—'} • {item.color || '—'}</Text>
          </View>

          {!!item.description && (
            <Text numberOfLines={2} style={{ color:'#4B5563', marginTop: 2, fontStyle: 'italic' }}>
              {item.description}
            </Text>
          )}

          {!!Array.isArray(item.occasions) && item.occasions.length > 0 && (
            <View style={{ flexDirection:'row', flexWrap:'wrap', gap: 6, marginTop: 6 }}>
              {item.occasions.map(tag => {
                const active = tagFilters.has(tag);
                return (
                  <TouchableOpacity
                    key={tag}
                    onPress={() => toggleTagFilter(tag)}
                    style={[styles.pill, { backgroundColor: active ? '#dbeafe' : '#f3f4f6' }]}
                  >
                    <Text style={[styles.pillTxt, { color: active ? '#1e40af' : '#111' }]}>{tag}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {!!Object.keys(chips).length && (
            <View style={{ marginTop: 8, gap: 6 }}>
              {Object.entries(chips).map(([k, v]) => (
                k === '_conf' ? null : (
                  <SuggChip
                    key={k}
                    label={k}
                    value={String(v)}
                    busy={!!savingField[`${item.id}:${k}`]}
                    onApply={() => applyField(item, k, v)}
                    onDismiss={() => dismissField(item.id, k)}
                  />
                )
              ))}
            </View>
          )}

          <TouchableOpacity onPress={() => { setEditing(item); setSheetOpen(true); }}>
            <Text style={{ color: '#2a9d8f', marginTop: 6 }}>Edit</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  loginWrap: { flex: 1, padding: 16, gap: 12, justifyContent: 'center' },
  title: { fontSize: 20, fontWeight: '600', marginBottom: 8, textAlign: 'center' },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 10, padding: 12 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },

  pill: { backgroundColor: '#eee', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  pillTxt: { fontWeight: '700' },

  // Match-count badge (compact + consistent height)
  countBadge: {
    minWidth: 28,
    height: 28,
    paddingHorizontal: 8,
    borderRadius: 999,
    backgroundColor: '#111827',
    alignItems: 'center',
    justifyContent: 'center',
  },
  countBadgeTxt: { color: '#fff', fontWeight: '700' },

  card: { flexDirection: 'row', gap: 12, backgroundColor: '#fff', borderRadius: 12, padding: 12, marginBottom: 12, elevation: 1, shadowOpacity: 0.04 },
  img: { width: 80, height: 80, borderRadius: 10, backgroundColor: '#eee' },
  name: { fontSize: 16, fontWeight: '600' },
  meta: { color: '#666' },

  suggRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', backgroundColor: '#f3f4f6', paddingHorizontal: 10, paddingVertical: 8, borderRadius: 10 },
  suggTxt: { color: '#111' },

  // Bottom action bar (edge-to-edge, safe-area aware)
  bottomBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255,255,255,0.97)',
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingTop: 10,
    zIndex: 20,
    elevation: 10,
    borderTopWidth: 1,
    borderColor: '#e5e7eb',
  },
  bottomBtn: {
    flex: 1,
    marginHorizontal: 6,
    paddingVertical: 12,
    borderRadius: 12,
    backgroundColor: '#2a9d8f',
    alignItems: 'center',
  },
  bottomBtnText: { color: '#fff', fontWeight: '700' },
});
