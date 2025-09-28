// components/GImage.js
// lastUpdated: 2025-08-25 (RN-only temporary)
import React from 'react';
import { Image as RNImage } from 'react-native';

const fitMap = { cover:'cover', contain:'contain', fill:'stretch', 'scale-down':'contain', none:'center' };

export default function GImage({ source, style, contentFit='cover', ...rest }) {
  const resizeMode = fitMap[contentFit] || undefined;
  return (
    <RNImage
      source={source}
      style={style}
      resizeMode={resizeMode}
      onError={(e) => console.warn('GImage error:', source?.uri, e?.nativeEvent?.error)}
      {...rest}
    />
  );
}
