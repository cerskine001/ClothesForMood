// components/ColorChip.js
// lastUpdated: 2025-08-25
import React from 'react';
import { View } from 'react-native';
import { colorFromName } from '../lib/colors';

export default function ColorChip({ name, size = 22, style }) {
  const bg = colorFromName(name);
  return (
    <View
      accessibilityLabel={`Color preview for ${name || 'unknown'}`}
      style={[{
        width: size, height: size, borderRadius: 6,
        backgroundColor: bg || '#eee', borderWidth: 1, borderColor: '#ddd'
      }, style]}
    />
  );
}
