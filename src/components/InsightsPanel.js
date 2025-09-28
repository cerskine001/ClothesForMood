// components/InsightsPanel.js
// lastUpdated: 2025-08-18 (keys + flexible since prop)

import React from 'react';
import { View, Text, Image, StyleSheet } from 'react-native';

export default function InsightsPanel({
  total = 0,
  worn = 0,
  unworn = 0,
  since,                // can be Date or string
  topWorn = [],         // [{ id?, name, image_url?, count }]
  byCategory = [],      // [{ label, count }]
  onSeeAll,
}) {
  const sinceText =
    since instanceof Date
      ? since.toLocaleDateString()
      : (since || '');

  return (
    <View style={styles.card}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>Insights</Text>
        {!!onSeeAll && (
          <Text onPress={onSeeAll} style={styles.seeAll}>See all</Text>
        )}
      </View>
      <Text style={styles.subtle}>Last 30 days since {sinceText}</Text>

      <View style={styles.kpiRow}>
        <KPI label="Total" value={total} />
        <KPI label="Worn" value={worn} accent />
        <KPI label="Unworn" value={unworn} />
      </View>

      {!!topWorn.length && (
        <>
          <Text style={styles.sectionLabel}>Top worn (30d)</Text>
          <View style={{ flexDirection: 'row', gap: 12 }}>
            {topWorn.map((it, idx) => (
              <View key={it.id ?? `${it.name}-${idx}`} style={{ alignItems: 'center' }}>
                <Image
                  source={ it.image_url ? { uri: it.image_url } : require('../assets/garment_square.png') }
                  style={{ width: 40, height: 40, borderRadius: 8, backgroundColor: '#eee' }}
                />
                <Text style={styles.subtle}>{it.count}x</Text>
              </View>
            ))}
          </View>
        </>
      )}

      {!!byCategory.length && (
        <>
          <Text style={styles.sectionLabel}>Worn by category</Text>
          {byCategory.map((row) => (
            <View key={row.label} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={{ width: 100 }}>{row.label}</Text>
              <View style={{ flex: 1, height: 6, backgroundColor: '#e5e7eb', borderRadius: 999 }}>
                <View style={{
                  width: `${Math.min(100, (row.count / Math.max(1, total)) * 100)}%`,
                  height: 6,
                  backgroundColor: '#2a9d8f',
                  borderRadius: 999
                }}/>
              </View>
              <Text style={styles.subtle}>{row.count}</Text>
            </View>
          ))}
        </>
      )}
    </View>
  );
}

function KPI({ label, value, accent }) {
  return (
    <View style={[styles.kpi, accent && styles.kpiAccent]}>
      <Text style={styles.kpiValue}>{value}</Text>
      <Text style={styles.kpiLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor:'#fff', borderRadius:12, padding:12, marginTop:8 },
  headerRow: { flexDirection:'row', justifyContent:'space-between', alignItems:'center' },
  title: { fontSize:16, fontWeight:'700' },
  seeAll: { color:'#6b7280', fontWeight:'700' },
  subtle: { color:'#6b7280' },
  kpiRow: { flexDirection:'row', gap:12, marginTop:8, marginBottom:8 },
  kpi: { backgroundColor:'#f3f4f6', borderRadius:10, padding:8, alignItems:'center', width:72 },
  kpiAccent: { backgroundColor:'#d1fae5' },
  kpiValue: { fontSize:18, fontWeight:'800' },
  kpiLabel: { color:'#374151', fontWeight:'600' },
  sectionLabel: { marginTop:8, marginBottom:6, fontWeight:'700' },
});
