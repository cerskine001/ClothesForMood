// File: components/AskAIModal.js
// Voice + pulsing mic + locale picker; single start/stop path

import { useEffect, useRef, useState } from 'react';
import {
  Modal, View, Text, TextInput, TouchableOpacity, StyleSheet, Animated, Easing, Platform, PermissionsAndroid
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { supabase } from '../lib/supabase';


export default function AskAIModal({
  visible,
  onClose,
  onApplyFilter,          // (Set(ids)) => void
  onLocalSearch,          // (text) => number | void
  enableVoice = false,
  liveLocal = true,       // stream partials into local search while speaking/typing
  autoRunAIOnFinal = true,
  matchCount,
  showLiveCount,
  closetId,
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  // live count
  const [liveCount, setLiveCount] = useState(null);

  // voice state
  const [voice, setVoice] = useState(null);     // module instance or null
  const [listening, setListening] = useState(false);
  const [locale, setLocale] = useState('en-US');
  const LOCALES = ['en-US', 'en-GB', 'en-CA', 'en-AU'];
  const [transcript, setTranscript] = useState('');
  const [voiceErr, setVoiceErr] = useState('');

  const debounceRef = useRef(null);
  const pulse = useRef(new Animated.Value(1)).current;

  // keep count in sync when not streaming
  useEffect(() => {
    if (!liveLocal && typeof matchCount === 'number') setLiveCount(matchCount);
  }, [matchCount, liveLocal]);

  // pulsing mic
  useEffect(() => {
    if (!listening) { pulse.setValue(1); return; }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1.25, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 1.0, duration: 700, easing: Easing.inOut(Easing.ease), useNativeDriver: true }),
      ])
    );
    loop.start();
    return () => loop.stop();
  }, [listening, pulse]);

 // load voice module only when visible & allowed
useEffect(() => {
  let alive = true;
  (async () => {
    if (!enableVoice || !visible) return;
    try {
      const modNs = await import('@react-native-voice/voice'); // dynamic import
      const Voice = modNs?.default ?? modNs;

      console.log('[voice] module loaded?', !!Voice);
      console.log('[voice] start available?', !!Voice?.start);

      if (!alive) return;
      if (!Voice?.start) { setVoice(null); return; }

      // listeners (set once)
      Voice.onSpeechStart = () => setListening(true);
      Voice.onSpeechEnd   = () => setListening(false);
      Voice.onSpeechPartialResults = (e) => {
        const t = (e?.value && e.value[0]) || '';
        setTranscript(t);
        if (liveLocal && t) {
          const n = onLocalSearch?.(t);
          if (typeof n === 'number') setLiveCount(n);
        }
      };
      Voice.onSpeechResults = (e) => {
        const t = (e?.value && e.value[0]) || '';
        setTranscript(t);
        if (liveLocal && t) onLocalSearch?.(t);
      };
      Voice.onSpeechError = (e) => {
        setListening(false);
        setVoiceErr(e?.error?.message || 'Speech error');
      };

      setVoice(Voice);
    } catch {
      if (alive) setVoice(null);
    }
  })();
  return () => { alive = false; };
}, [enableVoice, visible, liveLocal, onLocalSearch]);

  // cleanup
  useEffect(() => {
    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      if (voice?.removeAllListeners) {
        try {
          voice.removeAllListeners();
          voice.destroy?.();
        } catch {}
      }
    };
  }, [voice]);

  // stop safely if modal closes while listening
  useEffect(() => {
    if (!visible && listening) {
      (async () => { try { await voice?.stop?.(); } catch {} setListening(false); })();
    }
  }, [visible, listening, voice]);

  function debouncedLocal(val) {
    if (!liveLocal || !onLocalSearch) return;
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => {
      const n = onLocalSearch?.(val);
      if (typeof n === 'number') setLiveCount(n);
    }, 250);
  }

// ---- add near top of file ----
async function ensureMicPermission() {
  if (Platform.OS !== 'android') return true;
  const perm = PermissionsAndroid.PERMISSIONS.RECORD_AUDIO;
  try {
    const has = await PermissionsAndroid.check(perm);
    if (has) return true;
    const res = await PermissionsAndroid.request(perm, {
      title: 'Microphone permission',
      message: 'ClothesForMood needs microphone access for voice search.',
      buttonPositive: 'OK',
    });
    return res === PermissionsAndroid.RESULTS.GRANTED;
  } catch (e) {
    console.log('[voice] perm error', e);
    return false;
  }
}



async function startVoice() {
  if (!voice?.start) { setVoiceErr('Voice module not available'); return; }

  // check mic
  const ok = await ensureMicPermission();
  if (!ok) { setVoiceErr('Microphone permission denied'); return; }

  // check services (Android only)
  try {
    const svc = await voice.getSpeechRecognitionServices?.();
    if (svc) console.log('[voice] services', svc);
  } catch (e) {
    console.log('[voice] getSpeechRecognitionServices error', e);
  }

  // try the chosen locale, then en-US as a fallback
  const tryLocales = Array.from(new Set([locale || 'en-US', 'en-US']));
  setVoiceErr('');
  setTranscript('');
  setListening(false);

  for (const loc of tryLocales) {
    try {
      console.log('[voice] starting recognizer for', loc);
      // optimistic flag; onSpeechStart will confirm
      setListening(true);
      await voice.start(loc);

      // safety: if start didn’t trigger onSpeechStart in 1.5s, treat as failure
      setTimeout(() => {
        if (!listening) {
          console.log('[voice] no onSpeechStart after start()');
          setVoiceErr('Could not start speech recognizer. Check Google “Speech Services” and mic permission.');
        }
      }, 1500);

      return; // started OK
    } catch (e) {
      console.log('[voice] start error for', loc, e?.message || e);
      setListening(false);
      setVoiceErr(e?.message || String(e));
      // loop to next locale
    }
  }
}


async function stopVoice() {
  try { await voice?.stop?.(); } catch (e) { console.log('[voice] stop error', e); }
  setListening(false);
  if (autoRunAIOnFinal && transcript) onLocalSearch?.(transcript);
}

  async function onAskRun(override) {
    const prompt = (override ?? text ?? '').trim();
    if (!prompt) { setError('Please enter what you’re looking for.'); return; }
    setError('');
    try {
      setBusy(true);
      const { data, error } = await supabase.functions.invoke('ai-closet', {
        body: { prompt, closet_id: closetId },
      });
      if (error) throw error;
      const ids = (data?.garment_ids || data?.ids || []).filter(Boolean);
      if (!ids.length) { setError('AI didn’t find anything. Try different words, or use Local search.'); return; }
      onApplyFilter?.(new Set(ids));
      setText(''); setLiveCount(null);
      onClose?.();
    } catch (e) {
      setError(e.message || 'AI request failed. Try Local search.');
    } finally { setBusy(false); }
  }

  function onAskLocal() {
    const t = text.trim();
    if (!t) { setError('Please enter what you’re looking for.'); return; }
    const n = onLocalSearch?.(t);
    if (typeof n === 'number') setLiveCount(n);
    setError('');
    onClose?.();
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.askBackdrop}>
        <View style={styles.askSheet}>
          <Text style={{ fontWeight:'700', fontSize:16, marginBottom:8 }}>Ask AI to find items</Text>

          <TextInput
            value={text}
            onChangeText={(t)=>{ setText(t); if (liveLocal) debouncedLocal(t); }}
            placeholder={`e.g., "black dress for a formal dinner", "red tops for party"`}
            style={[styles.input, { marginBottom: 8 }]}
          />

          {!!error && <Text style={{ color:'#b91c1c', marginBottom: 8 }}>{error}</Text>}

          {showLiveCount && (typeof liveCount === 'number') && (
            <Text style={{ color:'#6b7280', marginBottom: 8 }}>
              Matches: <Text style={{ fontWeight:'700', color:'#111' }}>{liveCount}</Text>
            </Text>
          )}

          {/* Controls */}
          <View style={{ flexDirection:'row', gap: 8, alignItems:'center', flexWrap:'wrap' }}>
            <TouchableOpacity
              disabled={busy}
              onPress={() => onAskRun()}
              style={[styles.pill, { backgroundColor:'#2a9d8f', opacity: busy ? 0.7 : 1 }]}
            >
              <Text style={[styles.pillTxt, { color:'#fff' }]}>{busy ? 'Thinking…' : 'Ask AI'}</Text>
            </TouchableOpacity>

            <TouchableOpacity onPress={onAskLocal} style={[styles.pill, { backgroundColor:'#e5e7eb' }]}>
              <Text style={[styles.pillTxt, { color:'#111' }]}>Local search</Text>
            </TouchableOpacity>

            {enableVoice && (
              <TouchableOpacity
                onPress={listening ? stopVoice : startVoice}
                style={[
                  styles.pill,
                  { backgroundColor: listening ? '#fecaca' : '#eef2ff', flexDirection:'row', alignItems:'center', gap:8 }
                ]}
                accessibilityLabel={listening ? 'Stop listening' : 'Start voice'}
              >
                <Ionicons name="mic-outline" size={18} color={listening ? '#991b1b' : '#1d4ed8'} />
                {listening && (
                  <Animated.View
                    style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: '#ef4444', transform: [{ scale: pulse }] }}
                  />
                )}
                <Text style={[styles.pillTxt, { color: listening ? '#991b1b' : '#1d4ed8' }]}>
                  {listening ? 'Stop' : 'Voice'}
                </Text>
              </TouchableOpacity>
            )}
          </View>

          {/* Locale chips */}
          {enableVoice && (
            <View style={{ flexDirection:'row', flexWrap:'wrap', gap:8, marginTop:8 }}>
              {LOCALES.map(l => {
                const active = l === locale;
                return (
                  <TouchableOpacity
                    key={l}
                    onPress={() => setLocale(l)}
                    style={{ paddingHorizontal:10, paddingVertical:6, borderRadius:999, backgroundColor: active ? '#1f2937' : '#f3f4f6' }}
                  >
                    <Text style={{ color: active ? '#fff' : '#111', fontWeight:'700' }}>{l}</Text>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}

          {/* Voice status */}
          {!!transcript && <Text style={{ marginTop: 6, color: '#374151' }}>{transcript}</Text>}
          {!!voiceErr && <Text style={{ color:'#b91c1c', marginTop: 6 }}>{voiceErr}</Text>}

          <View style={{ marginTop: 12, flexDirection:'row', gap:8 }}>
            <TouchableOpacity onPress={onClose} style={[styles.pill, { backgroundColor:'#f3f4f6' }]}>
              <Text style={[styles.pillTxt, { color:'#111' }]}>Close</Text>
            </TouchableOpacity>
          </View>

          {enableVoice && liveLocal && (
            <Text style={{ marginTop: 8, color:'#6b7280', fontSize: 12 }}>
              Tip: while speaking, I’ll live-filter locally; when you stop, I’ll run the AI match.
            </Text>
          )}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  askBackdrop: { flex:1, backgroundColor:'rgba(0,0,0,0.3)', justifyContent:'center', padding: 20 },
  askSheet: { backgroundColor:'#fff', borderRadius:12, padding:16 },
  input: { borderWidth: 1, borderColor: '#ccc', borderRadius: 10, padding: 12 },
  pill: { backgroundColor: '#eee', paddingHorizontal: 12, paddingVertical: 8, borderRadius: 999 },
  pillTxt: { fontWeight: '700' },
});
