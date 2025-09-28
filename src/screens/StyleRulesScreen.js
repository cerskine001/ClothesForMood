import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ActivityIndicator, Alert } from 'react-native';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import { supabase } from '../lib/supabase';

export default function StyleRulesScreen() {
  const navigation = useNavigation();

  const [session, setSession] = useState(null);
  const [closet, setCloset] = useState(null);
  const [loading, setLoading] = useState(true);

  // JSON doc from DB (rules jsonb)
  const [doc, setDoc] = useState({}); // { color_prefer: { colors:[], points:number }, ... }

  // UI state for the color rule
  const [colors, setColors] = useState([]);
  const [points, setPoints] = useState(1);
  const [draft, setDraft] = useState('');

  // ---- auth ----
  useEffect(() => {
    const sub = supabase.auth.onAuthStateChange((_e, s) => setSession(s)).data.subscription;
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null));
    return () => sub.unsubscribe();
  }, []);

  // ---- ensure closet ----
  useEffect(() => {
    if (!session?.user) return;
    (async () => {
      try {
        const { data: have } = await supabase
          .from('closets').select('*')
          .eq('owner', session.user.id).limit(1).maybeSingle();

        let c = have;
        if (!c) {
          const { data: created, error } = await supabase
            .from('closets')
            .insert({ owner: session.user.id, name: 'Main Closet' })
            .select('*').single();
          if (error) throw error;
          c = created;
        }
        setCloset(c);
      } catch (e) {
        Alert.alert('Closet error', e.message);
      }
    })();
  }, [session?.user?.id]);

  // ---- load or create style_rules row (by closet_id) ----
  const loadRules = useCallback(async () => {
    if (!closet?.id) return;
    setLoading(true);
    try {
      const { data: row, error } = await supabase
        .from('style_rules')
        .select('rules')
        .eq('closet_id', closet.id)
        .limit(1)
        .maybeSingle();
      if (error) throw error;

      let rulesDoc = row?.rules || {};

      // if missing, create an empty row for this closet
      if (!row) {
        const empty = { color_prefer: { colors: [], points: 1 } };
        const { error: insErr } = await supabase
          .from('style_rules')
          .insert({ closet_id: closet.id, rules: empty });
        if (insErr) throw insErr;
        rulesDoc = empty;
      }

      setDoc(rulesDoc);
      const cp = rulesDoc.color_prefer || { colors: [], points: 1 };
      setColors(Array.isArray(cp.colors) ? cp.colors : []);
      setPoints(Number(cp.points) || 1);

      // badge = number of active rule groups in the doc
      const ruleCount =
        (Array.isArray(cp.colors) && cp.colors.length > 0 ? 1 : 0);
      navigation.setOptions({ tabBarBadge: ruleCount > 0 ? ruleCount : undefined });
    } catch (e) {
      Alert.alert('Rules error', e.message);
    } finally {
      setLoading(false);
    }
  }, [closet?.id, navigation]);

  useFocusEffect(useCallback(() => { loadRules(); }, [loadRules]));

  // ---- UI handlers ----
  const addColor = () => {
    const c = (draft || '').trim().toLowerCase();
    if (!c) return;
    if (colors.includes(c)) { setDraft(''); return; }
    setColors(prev => [...prev, c]);
    setDraft('');
  };
  const removeColor = (c) => setColors(prev => prev.filter(x => x !== c));

  const saveRule = async () => {
    if (!closet?.id) return;
    try {
      const newDoc = {
        ...doc,
        color_prefer: { colors, points: Number(points) || 1 }
      };
      const { error } = await supabase
        .from('style_rules')
        .update({ rules: newDoc, updated_at: new Date().toISOString() })
        .eq('closet_id', closet.id);
      if (error) throw error;
      setDoc(newDoc);
      Alert.alert('Saved', 'Preferred colors updated.');
      const badge = colors.length > 0 ? 1 : 0;
      navigation.setOptions({ tabBarBadge: badge || undefined });
    } catch (e) {
      Alert.alert('Save error', e.message);
    }
  };

  if (!session) return <View style={styles.center}><Text>Sign in first.</Text></View>;
  if (loading)  return <View style={styles.center}><ActivityIndicator /></View>;

  return (
    <View style={{ flex: 1, padding: 12 }}>
      <Text style={styles.title}>Style rules</Text>

      {/* Preferred colors editor */}
      <View style={styles.card}>
        <Text style={styles.h2}>Preferred colors (+{Number(points)||1})</Text>
        <Text style={styles.help}>Items in these colors get a small scoring boost.</Text>

        {/* Chips */}
        <View style={styles.chipsRow}>
          {colors.map(c => (
            <View key={c} style={styles.chip}>
              <View style={[styles.swatch, { backgroundColor: '#eee' }]} />
              <Text style={styles.chipText}>{c}</Text>
              <TouchableOpacity onPress={() => removeColor(c)}>
                <Text style={styles.x}>✕</Text>
              </TouchableOpacity>
            </View>
          ))}
          {colors.length === 0 && <Text style={{ color:'#6b7280' }}>None yet.</Text>}
        </View>

        {/* Add new */}
        <View style={styles.row}>
          <TextInput
            style={[styles.input, { flex: 1 }]}
            placeholder="e.g., navy"
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={addColor}
          />
          <TouchableOpacity onPress={addColor} style={styles.btn}>
            <Text style={styles.btnText}>Add</Text>
          </TouchableOpacity>
        </View>

        {/* Points */}
        <View style={[styles.row, { marginTop: 8 }]}>
          <Text style={{ width: 110, color:'#374151' }}>Boost points</Text>
          <TextInput
            style={[styles.input, { width: 70, textAlign: 'center' }]}
            keyboardType="number-pad"
            value={String(points)}
            onChangeText={(t) => setPoints(parseInt(t || '1', 10))}
          />
        </View>

        <TouchableOpacity onPress={saveRule} style={[styles.btn, { alignSelf:'flex-start', marginTop: 10 }]}>
          <Text style={styles.btnText}>Save</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex:1, alignItems:'center', justifyContent:'center' },
  title: { fontSize:18, fontWeight:'700', marginBottom:8 },
  card: { backgroundColor:'#fff', borderRadius:12, padding:12 },
  h2: { fontWeight:'700', marginBottom:4 },
  help: { color:'#6b7280', marginBottom:8 },
  row: { flexDirection:'row', alignItems:'center', gap:8 },
  input: { borderWidth:1, borderColor:'#ccc', borderRadius:8, padding:10 },
  btn: { backgroundColor:'#2a9d8f', paddingHorizontal:12, paddingVertical:8, borderRadius:8 },
  btnText: { color:'#fff', fontWeight:'700' },
  chipsRow: { flexDirection:'row', flexWrap:'wrap', gap:8 },
  chip: { flexDirection:'row', alignItems:'center', gap:6, backgroundColor:'#f3f4f6', paddingVertical:6, paddingHorizontal:10, borderRadius:999 },
  chipText: { fontWeight:'600' },
  x: { color:'#6b7280', marginLeft:2 },
  swatch: { width:10, height:10, borderRadius:2 }
});
