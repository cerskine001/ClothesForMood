// components/AskAIModal.diag.js
// Minimal voice-only modal for debugging @react-native-voice/voice
// Classic architecture friendly. Logs EVERYTHING.
// Usage: temporarily swap this in place of AskAIModal to isolate voice.

import React, { useEffect, useRef, useState } from 'react';
import {
  Modal, View, Text, TouchableOpacity, StyleSheet,
  Platform, PermissionsAndroid, ScrollView, Animated, Easing,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

const LOCALES = ['en-US', 'en-GB', 'en-CA', 'en-AU'];

export default function AskAIModalDiag({
  visible,
  onClose,
  defaultLocale = 'en-US',
}) {
  const [voice, setVoice] = useState(null);         // module namespace
  const [hasStart, setHasStart] = useState(false);  // feature flag
  const [locale, setLocale] = useState(defaultLocale);
  const [listening, setListening] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [error, setError] = useState('');
  const [events, setEvents] = useState([]);         // last few event logs

  // tiny pulsing dot while listening
  const pulse = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!listening) { pulse.setValue(1); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.25, duration: 650, useNativeDriver: true, easing: Easing.inOut(Easing.ease) }),
        Animated.timing(pulse, { toValue: 1.00, duration: 650, useNativeDriver: true, easing: Easing.inOut(Easing.ease) }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [listening, pulse]);

  function log(msg, extra) {
    const line = typeof msg === 'string' ? msg : String(msg);
    console.log('[voice-diag]', line, extra ?? '');
    setEvents(prev => [line].concat(prev).slice(0, 40));
  }

  // Dynamically import the module when the modal first shows
  useEffect(() => {
    let alive = true;
    (async () => {
      if (!visible) return;
      try {
        const modNs = await import('@react-native-voice/voice'); // dynamic import
        const Voice = modNs?.default ?? modNs;
        if (!alive) return;

        // Wire listeners (minimal but noisy)
        Voice.onSpeechStart = () => { log('onSpeechStart'); setListening(true); };
        Voice.onSpeechEnd   = () => { log('onSpeechEnd'); setListening(false); };
        Voice.onSpeechError = (e) => {
          const msg = e?.error?.message || JSON.stringify(e);
          log('onSpeechError: ' + msg);
          setError(msg);
          setListening(false);
        };
        Voice.onSpeechPartialResults = (e) => {
          const val = (e?.value && e.value[0]) || '';
          log('partial: ' + val);
          setTranscript(val);
        };
        Voice.onSpeechResults = (e) => {
          const val = (e?.value && e.value[0]) || '';
          log('final: ' + val);
          setTranscript(val);
        };

        setVoice(Voice);
        setHasStart(!!Voice?.start);
        log(`module loaded -> has start: ${!!Voice?.start}`);
        // Optional: dump keys to see which methods are present
        log('keys: ' + Object.keys(Voice || {}).join(', '));
      } catch (e) {
        log('import failed: ' + (e?.message || String(e)));
        setVoice(null);
        setHasStart(false);
      }
    })();
    return () => { alive = false; };
  }, [visible]);

  // Clean up listeners on unmount
  useEffect(() => {
    return () => {
      try {
        voice?.destroy?.();
        voice?.removeAllListeners?.();
      } catch {}
    };
  }, [voice]);

  async function ensureMicPermission() {
    if (Platform.OS !== 'android') return true;
    const perm = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
    const granted = await PermissionsAndroid.check(perm);
    if (granted) return true;
    const res = await PermissionsAndroid.request(perm);
    return res === PermissionsAndroid.RESULTS.GRANTED;
  }

  async function handleStart() {
    setError('');
    if (!voice?.start) {
      log('start() missing on module — classic symptom of wrong arch/dev client');
      setHasStart(false);
      return;
    }
    const ok = await ensureMicPermission();
    if (!ok) {
      const msg = 'Microphone permission denied';
      log(msg); setError(msg);
      return;
    }
    try {
      log(`calling start(${locale})`);
      await voice.start(locale);
      setListening(true);
    } catch (e) {
      const msg = e?.message || String(e);
      log('start error: ' + msg);
      setError(msg);
      setListening(false);
    }
  }

  async function handleStop() {
    try {
      log('calling stop()');
      await voice?.stop?.();
    } catch (e) {
      log('stop error: ' + (e?.message || String(e)));
    } finally {
      setListening(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>

          <Text style={styles.title}>Voice Diagnostic</Text>

          <View style={{ flexDirection:'row', gap:8, flexWrap:'wrap', marginBottom:10 }}>
            {LOCALES.map(l => {
              const active = l === locale;
              return (
                <TouchableOpacity
                  key={l}
                  onPress={() => setLocale(l)}
                  style={[styles.chip, { backgroundColor: active ? '#111827' : '#f3f4f6' }]}
                >
                  <Text style={{ color: active ? '#fff' : '#111', fontWeight:'700' }}>{l}</Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <View style={{ flexDirection:'row', alignItems:'center', gap:12 }}>
            <TouchableOpacity
              disabled={!hasStart}
              onPress={listening ? handleStop : handleStart}
              style={[
                styles.btn,
                { backgroundColor: listening ? '#ef4444' : '#16a34a', opacity: hasStart ? 1 : 0.5 }
              ]}
            >
              <Ionicons name="mic-outline" size={18} color="#fff" />
              <Text style={styles.btnTxt}>{listening ? 'Stop' : 'Start'}</Text>
            </TouchableOpacity>

            {listening && (
              <Animated.View style={{ width:10, height:10, borderRadius:5, backgroundColor:'#ef4444', transform:[{ scale:pulse }] }} />
            )}

            <TouchableOpacity
              onPress={() => {
                log('dump keys: ' + Object.keys(voice || {}).join(', '));
                console.log('[voice-diag] module object:', voice);
              }}
              style={[styles.btn, { backgroundColor:'#0ea5e9' }]}
            >
              <Text style={styles.btnTxt}>Dump module</Text>
            </TouchableOpacity>
          </View>

          <Text style={{ marginTop:10, color:'#374151' }} numberOfLines={3}>
            <Text style={{ fontWeight:'700' }}>Transcript:</Text> {transcript || '—'}
          </Text>

          {!!error && <Text style={{ color:'#b91c1c', marginTop:6 }}>{error}</Text>}

          <Text style={{ marginTop:12, fontWeight:'700' }}>Event log (latest first)</Text>
          <ScrollView style={{ maxHeight:160, marginTop:6, borderWidth:1, borderColor:'#e5e7eb', borderRadius:8, padding:8 }}>
            {events.map((l, i) => (
              <Text key={i} style={{ color:'#374151', fontFamily: Platform.select({ android: 'monospace', ios: 'Menlo' }) }}>
                {l}
              </Text>
            ))}
          </ScrollView>

          <View style={{ flexDirection:'row', gap:8, marginTop:12 }}>
            <TouchableOpacity onPress={onClose} style={[styles.chip, { backgroundColor:'#f3f4f6' }]}>
              <Text style={{ fontWeight:'700' }}>Close</Text>
            </TouchableOpacity>
          </View>

          <Text style={{ marginTop:10, color:'#6b7280', fontSize:12 }}>
            If the Start button is disabled or logs say “start() missing”, rebuild a classic-architecture Dev Client
            and ensure RECORD_AUDIO is granted.
          </Text>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex:1, backgroundColor:'rgba(0,0,0,0.35)', justifyContent:'center', padding:20 },
  sheet: { backgroundColor:'#fff', borderRadius:12, padding:16 },
  title: { fontSize:16, fontWeight:'700', marginBottom:10 },
  chip: { paddingHorizontal:12, paddingVertical:8, borderRadius:999 },
  btn: { flexDirection:'row', gap:8, alignItems:'center', paddingHorizontal:14, paddingVertical:10, borderRadius:10 },
  btnTxt: { color:'#fff', fontWeight:'700' },
});
