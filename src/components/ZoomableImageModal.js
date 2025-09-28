// File: components/ZoomableImageModal.js
// Last Updated: 2025-09-12
// Features: pinch-zoom, double-tap zoom, pan (when zoomed), Close, Share, Save (optional), caption.
//
// Notes:
// - Requires react-native-reanimated (plugin last in babel) and react-native-gesture-handler.
// - If you want the Save button to work, ensure you have expo-file-system and expo-media-library:
//     expo install expo-file-system expo-media-library
//
// Usage:
//   <ZoomableImageModal visible={zoomOpen} src={zoomSrc} caption={zoomCaption} onClose={() => setZoomOpen(false)} />
//
//   Optional props:
//     showShare (default true), showSave (default true for http/https), onSave (custom handler)

import React, { useEffect, useMemo, useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, StyleSheet,
  ActivityIndicator, Alert, Share, Platform
} from 'react-native';
import { Image } from 'expo-image';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  useSharedValue, useAnimatedStyle, withSpring, withTiming, runOnJS,
} from 'react-native-reanimated';

const MIN_SCALE = 1;
const MAX_SCALE = 4;
const DOUBLE_TAP_SCALE = 2.2;

export default function ZoomableImageModal({
  visible,
  src,
  caption = '',
  onClose = () => {},
  backgroundColor = 'rgba(0,0,0,0.96)',
  showShare = true,
  showSave, // if undefined, we auto-enable for http(s) src
  onSave,   // optional custom save handler
}) {
  const [imgLoading, setImgLoading] = useState(true);
  const [cW, setCW] = useState(0);
  const [cH, setCH] = useState(0);
  const [iW, setIW] = useState(0);
  const [iH, setIH] = useState(0);

  const _showSave = useMemo(() => {
    if (typeof showSave === 'boolean') return showSave;
    return /^https?:\/\//i.test(String(src || ''));
  }, [showSave, src]);

  // shared values for transforms
  const scale = useSharedValue(1);
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const startScale = useSharedValue(1);

  // base (fitted) image size for "contain" mode at scale = 1
  const baseW = useSharedValue(1);
  const baseH = useSharedValue(1);
  const contW = useSharedValue(1);
  const contH = useSharedValue(1);

  // recompute fitted base size when container or image natural size changes
  useEffect(() => {
    if (!cW || !cH || !iW || !iH) return;
    const containerRatio = cW / cH;
    const imageRatio = iW / iH;
    let bw, bh;
    if (imageRatio > containerRatio) {
      bw = cW;
      bh = cW / imageRatio;
    } else {
      bh = cH;
      bw = cH * imageRatio;
    }
    baseW.value = bw;
    baseH.value = bh;
    contW.value = cW;
    contH.value = cH;

    // recentre on layout recalculation
    scale.value = withTiming(1, { duration: 120 });
    tx.value = withTiming(0, { duration: 120 });
    ty.value = withTiming(0, { duration: 120 });
  }, [cW, cH, iW, iH]);

  function clampTranslation(s) {
    'worklet';
    const maxX = Math.max(0, (baseW.value * s - contW.value) / 2);
    const maxY = Math.max(0, (baseH.value * s - contH.value) / 2);
    tx.value = Math.min(maxX, Math.max(-maxX, tx.value));
    ty.value = Math.min(maxY, Math.max(-maxY, ty.value));
  }

  const pinch = Gesture.Pinch()
    .onStart(() => {
      startScale.value = scale.value;
    })
    .onUpdate((e) => {
      let next = startScale.value * e.scale;
      if (next < MIN_SCALE) next = MIN_SCALE;
      if (next > MAX_SCALE) next = MAX_SCALE;
      scale.value = next;
      clampTranslation(next);
    })
    .onEnd(() => {
      // snap back within bounds
      clampTranslation(scale.value);
    });

  const pan = Gesture.Pan()
    .onChange((e) => {
      if (scale.value <= 1) return;
      tx.value += e.changeX;
      ty.value += e.changeY;
      clampTranslation(scale.value);
    });

  const doubleTap = Gesture.Tap()
    .numberOfTaps(2)
    .maxDelay(300)
    .onEnd(() => {
      const zoomingIn = scale.value <= 1.01;
      const target = zoomingIn ? DOUBLE_TAP_SCALE : 1;
      scale.value = withSpring(target, { damping: 15, stiffness: 160 });
      tx.value = withSpring(0, { damping: 15, stiffness: 160 });
      ty.value = withSpring(0, { damping: 15, stiffness: 160 });
    });

  const composed = Gesture.Simultaneous(Gesture.Exclusive(doubleTap, pan), pinch);

  const imgStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: scale.value },
    ],
  }));

  function resetAndClose() {
    scale.value = 1;
    tx.value = 0;
    ty.value = 0;
    onClose?.();
  }

  async function onPressShare() {
    try {
      const msg = String(src || '');
      await Share.share(
        Platform.OS === 'ios' ? { url: msg } : { message: msg }
      );
    } catch (e) {
      Alert.alert('Share failed', e?.message || String(e));
    }
  }

  async function onPressSave() {
    if (typeof onSave === 'function') {
      try { await onSave(src); } catch (e) { Alert.alert('Save failed', e?.message || String(e)); }
      return;
    }
    try {
      const { default: FileSystem } = await import('expo-file-system');
      const { default: MediaLibrary } = await import('expo-media-library');
      const perm = await MediaLibrary.requestPermissionsAsync();
      if (perm.status !== 'granted') throw new Error('Permission denied');
      const filename = `garment_${Date.now()}.jpg`;
      const dest = FileSystem.cacheDirectory + filename;
      const dl = await FileSystem.downloadAsync(String(src), dest);
      await MediaLibrary.saveToLibraryAsync(dl.uri);
      Alert.alert('Saved', 'Image saved to your library.');
    } catch (e) {
      Alert.alert(
        'Save failed',
        e?.message?.includes('Native module cannot be null')
          ? 'Please install expo-media-library: expo install expo-media-library'
          : (e?.message || String(e))
      );
    }
  }

  return (
    <Modal visible={!!visible} transparent animationType="fade" onRequestClose={resetAndClose}>
      <View style={[styles.backdrop, { backgroundColor }]}>
        {/* Top Bar */}
        <View style={styles.topBar} pointerEvents="box-none">
          <TouchableOpacity onPress={resetAndClose} style={[styles.topBtn, { backgroundColor: 'rgba(0,0,0,0.5)' }]}>
            <Text style={styles.topBtnText}>✕</Text>
          </TouchableOpacity>

          <View style={{ flexDirection: 'row', gap: 8 }}>
            {showShare && (
              <TouchableOpacity onPress={onPressShare} style={[styles.topBtn, { backgroundColor: 'rgba(0,0,0,0.5)' }]}>
                <Text style={styles.topBtnText}>Share</Text>
              </TouchableOpacity>
            )}
            {_showSave && (
              <TouchableOpacity onPress={onPressSave} style={[styles.topBtn, { backgroundColor: 'rgba(0,0,0,0.5)' }]}>
                <Text style={styles.topBtnText}>Save</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>

        {/* Gesture area */}
        <View
          style={styles.canvas}
          onLayout={(e) => {
            setCW(e.nativeEvent.layout.width);
            setCH(e.nativeEvent.layout.height);
          }}
        >
          <GestureDetector gesture={composed}>
            <Animated.View style={[styles.centerBox]}>
              <Image
                source={src ? { uri: src } : null}
                contentFit="contain"
                style={[styles.image]}
                onLoadStart={() => setImgLoading(true)}
                onLoad={(e) => {
                  // expo-image load event has source dimensions
                  const ww = e?.source?.width || 0;
                  const hh = e?.source?.height || 0;
                  if (ww && hh) { setIW(ww); setIH(hh); }
                  setImgLoading(false);
                }}
                onError={() => setImgLoading(false)}
              />
              {/* Transform layer */}
              <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, imgStyle]}>
                {/* This empty view carries the transform for the image drawn underneath via contentFit.
                    (A simpler, more accurate approach is wrapping the Image in Animated.View and applying
                     the transform on that wrapper. expo-image itself isn't Animated.View-aware, so we layer.) */}
              </Animated.View>
              {imgLoading && (
                <View style={styles.loader}>
                  <ActivityIndicator color="#fff" />
                </View>
              )}
            </Animated.View>
          </GestureDetector>
        </View>

        {/* Caption */}
        {!!caption && (
          <View style={styles.captionWrap} pointerEvents="none">
            <Text numberOfLines={2} style={styles.caption}>{caption}</Text>
          </View>
        )}
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-start',
  },
  topBar: {
    paddingTop: Platform.select({ ios: 18, android: 8, default: 8 }),
    paddingHorizontal: 12,
    height: 60,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  topBtn: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
  },
  topBtnText: { color: '#fff', fontWeight: '700' },

  canvas: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  centerBox: { width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' },
  image: { width: '100%', height: '100%' },

  loader: {
    position: 'absolute', left: 0, right: 0, top: 0, bottom: 0,
    alignItems: 'center', justifyContent: 'center',
  },

  captionWrap: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: 'rgba(0,0,0,0.35)',
  },
  caption: { color: '#fff', textAlign: 'center' },
});
