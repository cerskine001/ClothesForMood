// File: mood/MoodChips.js
import React from 'react';
import { View, TouchableOpacity, Text } from 'react-native';

const MOODS = ['neutral','happy','confident','sexy','chill','cozy'];
const norm = s => String(s||'').trim().toLowerCase();

export default function MoodChips({ mood='neutral', setMood, onChange }) {
  const change = (m) => {
    const n = norm(m);
    if (typeof setMood === 'function') setMood(n);
    else if (typeof onChange === 'function') onChange(n);
  };
  const current = norm(mood);

  return (
    <View style={{ flexDirection:'row', flexWrap:'wrap', gap:8 }}>
      {MOODS.map(m => (
        <TouchableOpacity
          key={m}
          onPress={() => change(m)}
          style={{
            paddingHorizontal: 10, paddingVertical: 6, borderRadius: 999,
            backgroundColor: current === m ? '#2a9d8f' : '#f3f4f6'
          }}
        >
          <Text style={{ color: current === m ? '#fff' : '#111', fontWeight:'700' }}>
            {m}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}


