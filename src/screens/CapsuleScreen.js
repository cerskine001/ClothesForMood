// File: screens/CapsuleScreen.js
// Last Updated: 2025-08-15
// Change Notes: Generates trip capsule from live garments; export CSV via Share.

import React, { useEffect, useState, useMemo } from 'react';
import { View, Text, Button, FlatList, Image, StyleSheet, Alert } from 'react-native';
import * as FileSystem from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { supabase } from '../lib/supabase';

export default function CapsuleScreen() {
  const [session, setSession] = useState(null);
  const [closet, setCloset] = useState(null);
  const [garments, setGarments] = useState([]);
  const [days, setDays] = useState(5); // simple default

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
        const { data: created } = await supabase
          .from('closets').insert({ owner: session.user.id, name: 'Main Closet' }).select('*').single();
        c = created;
      }
      setCloset(c);
      const { data: rows } = await supabase.from('garments').select('*').eq('closet_id', c.id);
      setGarments(rows || []);
    })();
  }, [session?.user?.id]);

  const capsule = useMemo(() => {
    // naive grouping
    const tops = garments.filter(g => /top|tee|shirt|blouse|sweater/i.test(g.category || ''));
    const bottoms = garments.filter(g => /jean|pant|skirt|short/i.test(g.category || ''));
    const layers = garments.filter(g => /jacket|coat|cardigan/i.test(g.category || ''));
    const shoes = garments.filter(g => /shoe|sandal|sneaker|heel|boot/i.test(g.category || ''));

    // pick N of each (favor favorites)
    const pick = (arr, n) => arr.sort((a,b)=> (b.favorite?1:0)-(a.favorite?1:0)).slice(0, Math.max(1, Math.min(n, arr.length)));
    return {
      tops: pick(tops, Math.min(days, 5)),
      bottoms: pick(bottoms, Math.min(Math.ceil(days/2), 3)),
      layers: pick(layers, 2),
      shoes: pick(shoes, 2),
    };
  }, [garments, days]);

  async function exportCSV() {
    try {
      const rows = [
        ['Section','Name','Category','Color'],
        ...['tops','bottoms','layers','shoes'].flatMap(section =>
          (capsule[section] || []).map(g => [section, g.name || '', g.category || '', g.color || ''])
        )
      ];
      const csv = rows.map(r => r.map(x => `"${(x ?? '').toString().replace(/"/g,'""')}"`).join(',')).join('\n');
      const fileUri = FileSystem.cacheDirectory + `capsule_${Date.now()}.csv`;
      await FileSystem.writeAsStringAsync(fileUri, csv, { encoding: FileSystem.EncodingType.UTF8 });
      const canShare = await Sharing.isAvailableAsync();
      if (canShare) await Sharing.shareAsync(fileUri);
      else Alert.alert('Saved', `CSV saved to ${fileUri}`);
    } catch (e) {
      Alert.alert('Export error', e.message);
    }
  }

  if (!session) return <View style={styles.center}><Text>Sign in on the Closet tab first.</Text></View>;

  return (
    <View style={{ flex: 1, padding: 12 }}>
      <Text style={styles.title}>Packing capsule for {days} days</Text>
      <Button title="Export CSV" onPress={exportCSV} />

      {['tops','bottoms','layers','shoes'].map(section => (
        <View key={section} style={{ marginTop: 12 }}>
          <Text style={styles.section}>{section.toUpperCase()}</Text>
          <FlatList
            data={capsule[section]}
            keyExtractor={i => i.id}
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 10 }}
            renderItem={({ item }) => (
              <View style={styles.card}>
                <Image
                  source={ item.image_url ? { uri: item.image_url } : require('../assets/garment_square.png') }
                  style={styles.img}
                />
                <Text numberOfLines={1} style={styles.name}>{item.name}</Text>
              </View>
            )}
          />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 18, fontWeight: '700', marginBottom: 8 },
  section: { fontWeight: '700', color: '#444' },
  card: { width: 120, padding: 8, backgroundColor: '#fff', borderRadius: 10 },
  img: { width: '100%', height: 90, borderRadius: 8, backgroundColor: '#eee', marginBottom: 6 },
  name: { fontSize: 12, fontWeight: '600' },
});

