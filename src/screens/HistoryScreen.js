// screens/HistoryScreen.js
// lastUpdated: 2025-08-22

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
   View, Text, StyleSheet, FlatList, TouchableOpacity,
   ActivityIndicator, Alert, Animated, Easing,
 } from 'react-native';
import GImage from '../components/GImage';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';
import { listHistory, deleteRecoSnapshot } from '../lib/history';
import { saveWornToday } from '../lib/wear';
import ColorChip from '../components/ColorChip';

// ---------- small UI atoms ----------
function RotChevron({ open, color = '#2563eb', size = 18 }) {
  const rot = useRef(new Animated.Value(open ? 1 : 0)).current;
  useEffect(() => {
    Animated.timing(rot, {
      toValue: open ? 1 : 0,
      duration: 150,
      easing: Easing.out(Easing.quad),
      useNativeDriver: true,
    }).start();
  }, [open]);
  const style = {
    transform: [
      {
        rotate: rot.interpolate({
          inputRange: [0, 1],
          outputRange: ['0deg', '90deg'],
        }),
      },
    ],
  };
  return (
    <Animated.View style={style}>
      <Ionicons name="chevron-forward" size={size} color={color} />
    </Animated.View>
  );
}

function Chip({ children }) {
  return (
    <View style={styles.chip}>
      <Text style={styles.chipTxt}>{children}</Text>
    </View>
  );
}

// ---------- helpers ----------
const fmtDate = iso =>
  new Date(iso).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
const fmtTime = iso =>
  new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

// ---------- snapshot card ----------
function SnapshotCard({ it, onWearAll, onDelete }) {
  const [open, setOpen] = useState(true);
  const tempLabel =
    it.wx?.temp != null
      ? `${Math.round(it.wx.temp)}°${it.wx?.units === 'metric' ? 'C' : 'F'}`
      : null;
  const sourceLabel = it.wx?.source ? String(it.wx.source).toUpperCase() : null;

  return (
    <View style={styles.card}>
      {/* Top row: “Snapshot” + time + per-row chevron */}
      <TouchableOpacity
        onPress={() => setOpen(v => !v)}
        style={styles.rowBetween}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      >
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Text style={styles.linkish}>Snapshot</Text>
          <Text style={styles.subtle}>{fmtTime(it.at)}</Text>
        </View>
        <RotChevron open={open} />
      </TouchableOpacity>

      {/* Title line similar to the mock */}
      <Text style={[styles.title, { marginTop: 6 }]}>
        {it.wx?.city ? `${it.wx.city} • ` : ''}
        {tempLabel ? `${tempLabel} • ` : ''}
        Mood: {it.mood || 'neutral'}
        {sourceLabel ? ` • ${sourceLabel}` : ''}
      </Text>

      {/* Chip row (Temp / Source) */}
      <View style={[styles.row, { flexWrap: 'wrap', gap: 8, marginTop: 6 }]}>
        {tempLabel ? <Chip>{tempLabel}</Chip> : null}
        {sourceLabel ? <Chip>Source: {sourceLabel}</Chip> : null}
      </View>

      {open && (
        <>
          {/* Compact meta line */}
          <Text style={[styles.subtle, { marginTop: 6 }]}>
            {fmtDate(it.at)} • {it.wx?.city || '—'} • {tempLabel || '—'} •{' '}
            {it.mood || 'neutral'} {sourceLabel ? `• ${sourceLabel}` : ''}
          </Text>

          {/* Thumbnails */}
          <View style={[styles.row, { marginTop: 10, flexWrap: 'wrap', gap: 10 }]}>
            {(it.top || []).slice(0, 8).map(g => (
              <View key={g.id} style={{ width: 70 }}>
                <GImage
   		source={ g.image_url ? { uri: g.image_url } : require('../assets/garment_square.png') }
   		style={styles.thumb}
   		contentFit="cover"
   		cachePolicy="none"
 		/>
          	<View style={{ flexDirection:'row', alignItems:'center', gap:4, marginTop: 2 }}>
        		<ColorChip name={g.color} size={10} />
        		<Text numberOfLines={1} style={styles.thumbLabel}>{g.name || '—'}</Text>
      	  	</View>
              </View>
            ))}
          </View>

          {!!it.outfitIds?.length && (
            <Text style={[styles.subtle, { marginTop: 6 }]}>
              Selected items: {it.outfitIds.length}
            </Text>
          )}

          {/* Actions */}
          <View style={{ flexDirection: 'row', gap: 10, marginTop: 12 }}>
            <TouchableOpacity
              onPress={onWearAll}
              style={[styles.pill, { backgroundColor: '#2a9d8f' }]}
            >
              <Text style={styles.pillTxt}>Wear all</Text>
            </TouchableOpacity>
            <TouchableOpacity
              onPress={onDelete}
              style={[styles.pill, { backgroundColor: '#ef4444' }]}
            >
              <Text style={styles.pillTxt}>Delete</Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </View>
  );
}

// ---------- screen ----------
export default function HistoryScreen() {
  const [session, setSession] = useState(null);
  const [closetId, setClosetId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [items, setItems] = useState([]);

  // track which dates are expanded
  const [openGroups, setOpenGroups] = useState({}); // { 'Aug 22, 2025': true }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  useEffect(() => {
    (async () => {
      if (!session?.user) {
        setLoading(false);
        return;
      }
      try {
        const { data: c } = await supabase
          .from('closets')
          .select('id')
          .eq('owner', session.user.id)
          .limit(1)
          .maybeSingle();
        setClosetId(c?.id || null);

        const rows = await listHistory({ userId: session.user.id, limit: 100 });
        setItems(rows || []);
      } catch (e) {
        Alert.alert('History error', e.message);
      } finally {
        setLoading(false);
      }
    })();
  }, [session?.user?.id]);

  const grouped = useMemo(() => {
    const map = new Map();
    for (const it of items) {
      const key = fmtDate(it.at);
      if (!map.has(key)) map.set(key, []);
      map.get(key).push(it);
    }
    // initialize groups as open if not seen yet
    const out = Array.from(map.entries()).map(([date, arr]) => ({ date, items: arr }));
    setOpenGroups(prev => {
      const next = { ...prev };
      for (const g of out) if (next[g.date] == null) next[g.date] = true;
      return next;
    });
    return out;
  }, [items]);

  async function handleWearAll(it) {
    if (!session?.user || !closetId) return;
    try {
      const ids = (it.top || []).map(g => g.id);
      for (const gid of ids) {
        await saveWornToday({
          userId: session.user.id,
          garmentId: gid,
          closetId,
          context: {
            occasion: 'history-rewear',
            temp: it.wx?.temp ?? null,
            mood: it.mood ?? null,
          },
        });
      }
      Alert.alert('Saved', `Marked ${ids.length} items as worn today.`);
    } catch (e) {
      Alert.alert('Save error', e.message);
    }
  }

  async function handleDelete(it) {
    try {
      await deleteRecoSnapshot(it.id);
      setItems(prev => prev.filter(x => x.id !== it.id));
    } catch (e) {
      Alert.alert('Delete error', e.message);
    }
  }

  if (!session)
    return (
      <View style={styles.center}>
        <Text>Sign in to view history.</Text>
      </View>
    );
  if (loading)
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );

  return (
    <FlatList
      data={grouped}
      keyExtractor={g => g.date}
      contentContainerStyle={{ padding: 12, paddingBottom: 24 }}
      renderItem={({ item: group }) => {
        const open = !!openGroups[group.date];
        return (
          <View style={styles.group}>
            <TouchableOpacity
              onPress={() =>
                setOpenGroups(prev => ({ ...prev, [group.date]: !prev[group.date] }))
              }
              style={[styles.rowBetween, { marginBottom: 6 }]}
              hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            >
              <Text style={styles.groupTitle}>{group.date}</Text>
              <RotChevron open={open} />
            </TouchableOpacity>

            {open &&
              group.items.map(it => (
                <SnapshotCard
                  key={it.id}
                  it={it}
                  onWearAll={() => handleWearAll(it)}
                  onDelete={() => handleDelete(it)}
                />
              ))}
          </View>
        );
      }}
      ListEmptyComponent={
        <Text style={{ alignSelf: 'center', marginTop: 40 }}>No snapshots yet.</Text>
      }
    />
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  group: { marginBottom: 12 },
  groupTitle: { fontSize: 18, fontWeight: '700' },

  card: { backgroundColor: '#fff', borderRadius: 12, padding: 12, marginTop: 6 },

  row: { flexDirection: 'row', alignItems: 'center' },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },

  linkish: { color: '#2563eb', fontWeight: '700' },
  title: { fontWeight: '700', fontSize: 16 },
  subtle: { color: '#6b7280' },

  chip: {
    backgroundColor: '#eef2f7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
  },
  chipTxt: { color: '#111', fontWeight: '600' },

  pill: { paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  pillTxt: { color: '#fff', fontWeight: '700' },

  thumb: { width: 70, height: 70, borderRadius: 8, backgroundColor: '#eee' },
  thumbLabel: { fontSize: 12, marginTop: 2, color: '#111' },
});
