// File: screens/RecommendScreen.js
// lastUpdated: 2025-09-17
// Adds ZoomableImageModal (tap any garment image), shows description under meta,
// requests description in AI saves elsewhere, and fixes duplicate `occasion` state.

import React, { useEffect, useMemo, useState } from 'react';
import {
  View, Text, TextInput, Button, FlatList, StyleSheet,
  TouchableOpacity, ActivityIndicator, Alert, SectionList, Platform,
  useWindowDimensions
} from 'react-native';

import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Location from 'expo-location';

import GImage from '../components/GImage';
import InsightsPanel from '../components/InsightsPanel';
import MoodChips from '../mood/MoodChips';
import ColorChip from '../components/ColorChip';
import ZoomableImageModal from '../components/ZoomableImageModal';

import { supabase } from '../lib/supabase';
import { fetchWeather } from '../lib/weather';
import { saveWornToday, getRecentWearCounts } from '../lib/wear';
import { createOutfitTemplate, listOutfits, getOutfitItems } from '../lib/outfits';
import { saveRecoSnapshot } from '../lib/history';

// Style rules
import { fetchStyleRules, evalRulesForGarment } from '../lib/styleRules';

// ───────────────────────────────────────────────────────────────────────────────
// Constants & helpers
// ───────────────────────────────────────────────────────────────────────────────
const UNITS_KEY = 'weather.units';
const MOOD_KEY = 'recommend.lastMood';
const OCCASION_KEY = 'recommend.lastOccasion';
const SHOW_LOWER_KEY = 'recommend.showLower';


const ALLOWED_MOODS = ['neutral','happy','confident','sexy','chill','cozy'];
const MOOD_ALIASES = {
  calm:'chill', relaxed:'chill',
  bold:'confident', powerful:'confident',
  flirty:'sexy',
  warm:'cozy', comfy:'cozy',
  joyful:'happy', excited:'happy'
};
const normalizeMood = (m) => {
  const t = String(m ?? '').trim().toLowerCase();
  if (ALLOWED_MOODS.includes(t)) return t;
  return MOOD_ALIASES[t] || 'neutral';
};

const OCCASION_OPTIONS = [
  { key: 'none',     label: 'Any' },
  { key: 'work',     label: 'Work' },
  { key: 'date',     label: 'Date' },
  { key: 'party',    label: 'Party' },
  { key: 'casual',   label: 'Casual' },
  { key: 'formal',   label: 'Formal' },
  { key: 'outdoors', label: 'Outdoors' },
];
const normalizeOccasion = (o) => {
  const t = String(o ?? '').trim().toLowerCase();
  const keys = OCCASION_OPTIONS.map(x => x.key);
  if (keys.includes(t)) return t;
  const aliases = { errands:'casual', chill:'casual', hike:'outdoors', goingout:'party', home:'casual' };
  return aliases[t] || 'none';
};

// Collapsible header
function SectionHeader({ title, isOpen, onToggle, right }) {
  return (
    <TouchableOpacity
      onPress={onToggle}
      style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 8 }}
    >
      <Text style={{ fontSize: 16, fontWeight: '700' }}>{title}</Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {right ?? null}
        <Text style={{ color: '#6b7280', fontWeight: '600' }}>{isOpen ? 'Hide' : 'Show'}</Text>
      </View>
    </TouchableOpacity>
  );
}

function OccasionChips({ occasion, setOccasion, styles }) {
  const opts = [
    { key: 'work',      label: 'Work' },
    { key: 'goingOut',  label: 'Going out' },
    { key: 'home',      label: 'Home' },
  ];
  return (
    <View style={{ flexDirection:'row', flexWrap:'wrap', gap: 8 }}>
      {opts.map(o => {
        const active = occasion === o.key;
        return (
          <TouchableOpacity
            key={o.key}
            onPress={() => setOccasion(o.key)}
            style={[styles.pillBtn, active && { backgroundColor:'#264653' }]}
          >
            <Text style={[{ fontWeight:'700' }, active && { color:'#fff' }]}>{o.label}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const fmtTime = (ms) => {
  if (!ms) return '';
  const d = new Date(ms);
  const h = d.getHours();
  const m = `${d.getMinutes()}`.padStart(2, '0');
  const ampm = h >= 12 ? 'PM' : 'AM';
  const hh = ((h + 11) % 12) + 1;
  return `${hh}:${m} ${ampm}`;
};

// ───────────────────────────────────────────────────────────────────────────────
// Screen
// ───────────────────────────────────────────────────────────────────────────────
export default function RecommendScreen() {
  const { width } = useWindowDimensions();
  const compact = width < 380; // small iPhones
  const styles = React.useMemo(() => makeStyles(compact), [compact]);

  // Auth/closet/garments
  const [session, setSession] = useState(null);
  const [closet, setCloset] = useState(null);
  const [garments, setGarments] = useState([]);

  // Weather + UI
  const [zip, setZip] = useState('');
  const [units, setUnits] = useState('imperial');
  const [wx, setWx] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadingWx, setLoadingWx] = useState(false);
  const [fallbackNote, setFallbackNote] = useState('');

  // Mood / Occasion
  const [mood, setMood] = useState('neutral');
  const [occasion, setOccasion] = useState('none');

  const setMoodSafe = React.useCallback((m) => {
    const n = normalizeMood(m);
    setMood(n);
    AsyncStorage.setItem(MOOD_KEY, n).catch(() => {});
  }, []);
  const setOccasionSafe = React.useCallback((o) => {
    const n = normalizeOccasion(o);
    setOccasion(n);
    AsyncStorage.setItem(OCCASION_KEY, n).catch(() => {});
  }, []);

  // Wear counts (last 30d)
  const [counts, setCounts] = useState({});

  // Filtering / layout
  const [minScore, setMinScore] = useState(2);
  const [limit, setLimit] = useState(20);
  const [mode, setMode] = useState('top'); // 'top' | 'buckets'
  const [showLower, setShowLower] = useState(false);

  // Saved outfit previews
  const [outfitPreviews, setOutfitPreviews] = useState({});

  // Panels (collapsible)
  const [panels, setPanels] = useState({
    insights: false,
    outfits: false,
    recs: true,
  });
  const togglePanel = (k) => setPanels((p) => ({ ...p, [k]: !p[k] }));

  // Outfit selection + suggestions
  const [outfit, setOutfit] = useState([]);        // garment IDs
  const [suggested, setSuggested] = useState([]);  // garment objs
  const [recentOutfits, setRecentOutfits] = useState([]);
  const [showOutfit, setShowOutfit] = useState(false);
  const [outfitToggled, setOutfitToggled] = useState(false);

  // AI "why"
  const [whyMap, setWhyMap] = useState({}); // { [garmentId]: string }
  const [whyBusy, setWhyBusy] = useState({}); // { [garmentId]: true }
  const [outfitWhy, setOutfitWhy] = useState('');
  const [outfitWhyBusy, setOutfitWhyBusy] = useState(false);

  // Style rules
  const [rules, setRules] = useState([]);

  // NEW: zoom modal state
  const [zoomOpen, setZoomOpen] = useState(false);
  const [zoomSrc, setZoomSrc] = useState(null);
  const [zoomCaption, setZoomCaption] = useState('');

  // ── Auth bootstrap
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session ?? null));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Load saved units + mood + occasion once
  useEffect(() => {
    (async () => {
      try {
        const [savedUnits, savedMood, savedOcc, savedShowLower] = await Promise.all([
          AsyncStorage.getItem(UNITS_KEY),
          AsyncStorage.getItem(MOOD_KEY),
          AsyncStorage.getItem(OCCASION_KEY),
          AsyncStorage.getItem(SHOW_LOWER_KEY),
        ]);
        if (savedUnits === 'metric' || savedUnits === 'imperial') setUnits(savedUnits);
        if (savedMood) setMoodSafe(savedMood);
        if (savedOcc) setOccasionSafe(savedOcc);
        if (savedShowLower) setShowLower(savedShowLower === '1');
      } catch {}
    })();
  }, [setMoodSafe, setOccasionSafe]);

  // Persist toggles
  useEffect(() => { AsyncStorage.setItem(MOOD_KEY, mood).catch(()=>{}); }, [mood]);
  useEffect(() => { AsyncStorage.setItem(OCCASION_KEY, occasion).catch(()=>{}); }, [occasion]);
  useEffect(() => { AsyncStorage.setItem(SHOW_LOWER_KEY, showLower ? '1' : '0').catch(()=>{}); }, [showLower]);

  // Auto-collapse "Also consider" when switching to Buckets
  useEffect(() => { if (mode === 'buckets' && showLower) setShowLower(false); }, [mode, showLower]);

  // Bootstrap: closet + garments + initial weather
  useEffect(() => {
    (async () => {
      if (!session?.user) { setLoading(false); return; }
      try {
        // ensure closet
        const { data: have } = await supabase
          .from('closets').select('*').eq('owner', session.user.id).limit(1).maybeSingle();
        let c = have;
        if (!c) {
          const { data: created, error } = await supabase
            .from('closets').insert({ owner: session.user.id, name: 'Main Closet' }).select('*').single();
          if (error) throw error;
          c = created;
        }
        setCloset(c);

        // garments
        const { data: rows, error: gErr } = await supabase
          .from('garments')
          .select('*')
          .eq('closet_id', c.id)
          .order('created_at', { ascending: false });
        if (gErr) throw gErr;
        setGarments(rows || []);

        // wear counts (30d)
        try {
          const map = await getRecentWearCounts({ userId: session.user.id, days: 30 });
          const obj = Object.fromEntries(map.entries());
          setCounts(obj);
        } catch {}

        // initial weather
        await getByGPS(true);
      } catch (e) {
        setFallbackNote(e.message || 'Init error.');
      } finally {
        setLoading(false);
      }
    })();
  }, [session?.user?.id]);

  // Load style rules once
  useEffect(() => {
    (async () => {
      if (!session?.user) return;
      try {
        const r = await fetchStyleRules({ userId: session.user.id, closetId: closet?.id });
        setRules(r);
      } catch (e) { console.warn('style rules load:', e.message); }
    })();
  }, [session?.user?.id, closet?.id]);

  // Nudge outfit suggestion when mood/occasion changes if nothing selected
  useEffect(() => { if (outfit.length === 0) autoPickOutfit(); /* eslint-disable-line react-hooks/exhaustive-deps */ }, [mood, occasion]);

  // ── Weather helpers
  async function getByZip(z) {
    const useZip = (z ?? zip)?.trim();
    if (!useZip) return Alert.alert('ZIP needed', 'Enter a ZIP code first.');
    setLoadingWx(true);
    setFallbackNote('');
    try {
     const data = await fetchWeather({ units, zip: useZip, country: 'US' });
      setWx({ ...data, source: 'zip' });
    } catch (e) {
      setWx({
        city: '—',
        temp: units === 'metric' ? 20 : 68,
        feelsLike: units === 'metric' ? 20 : 68,
        hi: units === 'metric' ? 22 : 72,
        lo: units === 'metric' ? 16 : 61,
        description: 'default', condition: 'clear', sunrise: null, sunset: null,
      });
      setFallbackNote(e.message || 'Weather unavailable. Using defaults.');
    } finally { setLoadingWx(false); }
  }

  async function getByGPS(silent = false) {
    setLoadingWx(true);
    if (!silent) setFallbackNote('');
    try {
     
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== 'granted') throw new Error('Location permission denied.');
      const { coords } = await Location.getCurrentPositionAsync({});
      const data = await fetchWeather({ units, lat: coords.latitude, lon: coords.longitude });
      setWx({ ...data, source: 'gps' });
    } catch (e) {
      setWx({
        city: '—',
        temp: units === 'metric' ? 20 : 68,
        feelsLike: units === 'metric' ? 20 : 68,
        hi: units === 'metric' ? 22 : 72,
        lo: units === 'metric' ? 16 : 61,
        description: 'default', condition: 'clear', sunrise: null, sunset: null,
      });
      setFallbackNote(e.message || 'Weather unavailable. Using defaults.');
    } finally { setLoadingWx(false); }
  }

  async function toggleUnits() {
    const next = units === 'imperial' ? 'metric' : 'imperial';
    setUnits(next);
    await AsyncStorage.setItem(UNITS_KEY, next);
    if (zip?.trim()) getByZip(zip.trim());
    else getByGPS(true);
  }

  // ── Mood scoring
  function moodScore(g, moodName) {
    const color = (g.color || '').toLowerCase();
    const cat = (g.category || '').toLowerCase();
    const fabric = (g.fabric || '').toLowerCase();
    const weight = (g.weight || '').toLowerCase();
    const b = Number.isFinite(g.breathability) ? g.breathability : 3;
    const warm = Number.isFinite(g.warmth) ? g.warmth : 3;
    let s = 0;
    switch (moodName) {
      case 'happy':
        if (/(yellow|pink|white|light|bright|coral|turquoise)/.test(color)) s += 2;
        if (/(dress|skirt)/.test(cat)) s += 2;
        if (weight.includes('light')) s += 1;
        break;
      case 'confident':
        if (/(black|navy|charcoal)/.test(color)) s += 2;
        if (/(blazer|trouser|jean|heel|boot)/.test(cat)) s += 2;
        if (/(cotton|wool|twill|denim)/.test(fabric)) s += 1;
        break;
      case 'sexy':
        if (/(black|red|white)/.test(color)) s += 2;
        if (/(dress|skirt|top|heel)/.test(cat)) s += 2;
        if (b >= 3 && warm <= 3) s += 1;
        break;
      case 'chill':
        if (/(tee|t[-\s]?shirt|tank|short|sneaker|hoodie)/.test(cat)) s += 2;
        if (/(cotton|poly|jersey)/.test(fabric)) s += 1;
        break;
      case 'cozy':
        if (/(sweater|cardigan|hoodie|fleece)/.test(cat)) s += 2;
        if (/(wool|cashmere|fleece)/.test(fabric)) s += 2;
        if (warm >= 4) s += 1;
        if (/(cream|beige|brown|olive|navy|charcoal)/.test(color)) s += 1;
        break;
      default: break;
    }
    return s;
  }

  // ── Occasion scoring
  function occasionScore(g, occ) {
    const cat = (g.category || '').toLowerCase();
    const color = (g.color || '').toLowerCase();
    const fabric = (g.fabric || '').toLowerCase();
    let s = 0;
    switch (occ) {
      case 'work':
        if (/(blazer|trouser|shirt|blouse|polo)/.test(cat)) s += 2;
        if (/(loafer|heel|oxford)/.test(cat)) s += 1;
        if (/denim/.test(fabric)) s -= 1; break;
      case 'date':
        if (/(dress|skirt|top)/.test(cat)) s += 2;
        if (/(heel|boot)/.test(cat)) s += 1;
        if (/(black|red|white)/.test(color)) s += 1; break;
      case 'party':
        if (/(dress|skirt|blazer|top)/.test(cat)) s += 2;
        if (/(heel|boot)/.test(cat)) s += 1; break;
      case 'casual':
        if (/(tee|t[-\s]?shirt|hoodie|sweater|jean|short|sneaker)/.test(cat)) s += 2; break;
      case 'formal':
        if (/(dress|blazer|trouser|shirt|blouse|heel|oxford)/.test(cat)) s += 3;
        if (/jean/.test(cat)) s -= 2; break;
      case 'outdoors':
        if (/(boot|sneaker|jacket|parka|fleece|shell|waterproof)/.test(cat)) s += 2;
        if (/heel/.test(cat)) s -= 2; break;
      default: break;
    }
    return s;
  }
  function isOccasionBlocked(g, occasion) {
    const text = `${g.category || ''} ${g.name || ''}`.toLowerCase();
    const HOMEWEAR = /(robe|housecoat|lounge|sleep|pajama|night(gown)?|lingerie|slipper|flip[-\s]?flop)/;
    const SWIM     = /(swim|bikini|cover[-\s]?up)/;
    if (occasion === 'work') return HOMEWEAR.test(text) || SWIM.test(text);
    if (occasion === 'goingOut') return HOMEWEAR.test(text);
    return false;
  }

  // ── Scoring (weather + comfort + mood + occasion + rotation + rules)
  const scored = useMemo(() => {
    if (!wx) return [];

    const temp = wx.feelsLike ?? wx.temp ?? 70;
    const humid = wx.humidity ?? 50;
    const isMetric = units === 'metric';
    const tF = isMetric ? Math.round((temp * 9) / 5 + 32) : temp;

    const veryHot = tF >= 90;
    const hot     = tF >= 80 && tF < 90;
    const warm    = tF >= 70 && tF < 80;
    const mild    = tF >= 55 && tF < 70;
    const cool    = tF >= 40 && tF < 55;
    const cold    = tF < 40;

    const muggy = (humid ?? 0) >= 65;
    const rainy = /rain|drizzle|thunder/i.test(wx.condition || '');
    const snowy = /snow/i.test(wx.condition || '');

    return (garments || [])
      .map(g => {
        const wornCount = counts?.[g.id] ?? 0;

        // hard-gate by occasion
        if (isOccasionBlocked(g, occasion)) {
          return { ...g, _score: -9999, _blocked: true, _worn30d: wornCount };
        }

        let s = 0;

        // base + seasonality
        if (g.favorite) s += 1;
        if (g.category) {
          if ((cold || cool) && /(coat|jacket|sweater|hood|fleece|parka)/i.test(g.category)) s += 2;
          if ((hot || veryHot || warm) && /(tee|t[-\s]?shirt|tank|dress|short|skirt)/i.test(g.category)) s += 2;
        }

        // comfort attributes
        const weight = (g.weight || '').toLowerCase();
        const fabric = (g.fabric || '').toLowerCase();
        const b      = Number.isFinite(g.breathability) ? Number(g.breathability) : null;
        const warmIdx= Number.isFinite(g.warmth) ? Number(g.warmth) : null;

        // weight
        if (veryHot) { if (weight.includes('light')) s += 3; if (weight.includes('heavy')) s -= 3; }
        else if (hot) { if (weight.includes('light')) s += 2; if (weight.includes('heavy')) s -= 2; }
        else if (cold) { if (weight.includes('heavy')) s += 2; if (weight.includes('light')) s -= 1; }

        // breathability
        if (b != null) {
          if (veryHot || (hot && muggy)) s += (b - 3);
          if (cold && b >= 4) s -= 1;
        }

        // fabric hints
        if (fabric) {
          const isLinen = /linen/.test(fabric);
          const isCotton = /cotton/.test(fabric);
          const isWool = /wool|cashmere|merino/.test(fabric);
          const isPoly = /poly/.test(fabric);
          if (veryHot) {
            if (isLinen) s += 3;
            if (isCotton) s += 1;
            if (isWool) s -= 2;
            if (isPoly && muggy) s -= 1;
          } else if (cold) {
            if (isWool) s += 3;
            if (isLinen) s -= 2;
          }
        }

        // warmth index
        if (warmIdx != null) {
          if (veryHot) s -= (warmIdx - 3);
          if (cold)    s += (warmIdx - 3);
        }

        // precip
        if (rainy) {
          if (/(shell|trench|parka|rain|waterproof|windbreaker)/i.test(g.category || fabric)) s += 2;
          if (/(suede)/i.test(fabric)) s -= 2;
        }
        if (snowy) {
          if (/(down|puffer|wool|parka|boot)/i.test(g.category || fabric)) s += 2;
          if (/(sandal|heel|linen)/i.test(g.category || fabric)) s -= 2;
        }

        // mood + occasion
        s += moodScore(g, normalizeMood(mood));
        s += occasionScore(g, normalizeOccasion(occasion));

        // rotation penalty
        s -= Math.min(3, wornCount * 0.5);

        // style rules
        const ruleRes = evalRulesForGarment(g, {
          mood: normalizeMood(mood),
          occasion,
          wxCondition: wx?.condition || '',
          tempF: (units === 'metric'
            ? Math.round((wx?.feelsLike ?? wx?.temp ?? 70) * 9/5 + 32)
            : (wx?.feelsLike ?? wx?.temp ?? 70)),
          worn30d: wornCount,
        }, rules);

        if (ruleRes?.blocked) {
          return { ...g, _score: -9999, _blocked: true, _worn30d: wornCount };
        }
        s += ruleRes.delta;

        s -= Math.min(3, wornCount * 0.5);
        return { ...g, _score: s, _worn30d: wornCount };
      })
      .filter(g => !g._blocked)
      .sort((a, b) => b._score - a._score);
  }, [garments, wx, units, counts, mood, occasion, rules]);

  // Derived insights
  const insights = useMemo(() => {
    const total = garments?.length || 0;
    const wornMap = counts || {};
    const wornIds = Object.keys(wornMap).filter((id) => wornMap[id] > 0);

    const worn = wornIds.length;
    const unworn = Math.max(0, total - worn);

    const byId = new Map(garments.map(g => [g.id, g]));
    const topWorn = wornIds
      .map(id => ({ id, count: wornMap[id], g: byId.get(id) }))
      .sort((a, b) => b.count - a.count)
      .map(x => ({ name: x.g?.name || 'Unknown', color: x.g?.color || '', count: x.count }));

    const sinceDate = new Date(Date.now() - 30*24*60*60*1000).toISOString().slice(0,10);

    const catMap = new Map();
    wornIds.forEach(id => {
      const g = byId.get(id);
      const label = (g?.category || 'Other').trim() || 'Other';
      catMap.set(label, (catMap.get(label) || 0) + 1);
    });
    const byCategory = Array.from(catMap.entries())
      .map(([label, count]) => ({ label, count }))
      .sort((a,b) => b.count - a.count);

    return { total, worn, unworn, topWorn, byCategory, sinceDate };
  }, [garments, counts]);

  // Top list filter + lower peek
  const topFiltered = useMemo(() => {
    if (!scored?.length) return { top: [], lower: [] };
    const top = scored.filter(g => g._score >= minScore);
    const lower = scored.filter(g => g._score < minScore);
    return {
      top: top.slice(0, limit),
      lower: lower.slice(0, Math.max(0, 50 - limit)),
    };
  }, [scored, minScore, limit]);

  // WX brief
  const wxBrief = () => ({
    tempF: units === 'metric'
      ? Math.round(((wx?.feelsLike ?? wx?.temp ?? 70) * 9) / 5 + 32)
      : (wx?.feelsLike ?? wx?.temp ?? 70),
    condition: wx?.condition || 'clear',
    humidity: wx?.humidity ?? null,
    units,
    mood: normalizeMood(mood),
    occasion: normalizeOccasion(occasion),
  });

  // Local “why” (garment)
  function buildLocalWhy(g) {
    const reasons = [];
    const info = wxBrief();
    const tF = info.tempF ?? 70;
    const hot = tF >= 80, veryHot = tF >= 90, cold = tF < 40;
    const rainy = /rain|drizzle|thunder/i.test(info.condition || '');
    const snowy = /snow/i.test(info.condition || '');
    const muggy = (info.humidity ?? 0) >= 65;

    const color = (g.color || '').toLowerCase();
    const cat = (g.category || '').toLowerCase();
    const fabric = (g.fabric || '').toLowerCase();
    const weight = (g.weight || '').toLowerCase();
    const b = Number.isFinite(g.breathability) ? g.breathability : null;
    const warm = Number.isFinite(g.warmth) ? g.warmth : null;

    if (g.favorite) reasons.push('you marked it as a favorite');

    if (cat) {
      if (cold && /(coat|jacket|sweater|hood|fleece|parka)/i.test(cat)) reasons.push('great outer layer for cold');
      if ((hot || veryHot) && /(tee|t[-\s]?shirt|tank|dress|short|skirt)/i.test(cat)) reasons.push('light category for heat');
    }

    if (weight.includes('light') && (hot || veryHot)) reasons.push('lightweight for hot weather');
    if (weight.includes('heavy') && cold) reasons.push('heavier weight adds warmth');

    if (fabric) {
      if (veryHot && /linen/.test(fabric)) reasons.push('breathable linen helps in high heat');
      if (cold && /wool|cashmere|merino/.test(fabric)) reasons.push('warm wool for cold temps');
      if (rainy && /(shell|trench|parka|waterproof|windbreaker)/i.test(fabric)) reasons.push('weather-resistant fabric');
      if (muggy && /poly/.test(fabric)) reasons.push('light poly can feel sticky in humidity');
    }

    if (b != null) {
      if ((hot || veryHot || (hot && muggy)) && b >= 4) reasons.push('higher breathability keeps you cool');
    }
    if (warm != null) {
      if (cold && warm >= 4) reasons.push('extra warmth for low temps');
      if (veryHot && warm <= 2) reasons.push('low warmth is better in heat');
    }

    if (rainy) reasons.push('adjusted for rainy conditions');
    if (snowy) reasons.push('adjusted for snow');

    // Mood nudge
    switch (info.mood) {
      case 'happy': {
        const hits = [];
        if (/(yellow|pink|white|bright|coral|turquoise|light)/.test(color)) hits.push('bright color');
        if (/(dress|skirt)/.test(cat)) hits.push('playful category');
        if (weight.includes('light')) hits.push('lightweight feel');
        if (hits.length) reasons.push(`fits your “happy” mood (${hits.join(', ')})`);
        break;
      }
      case 'confident': {
        const hits = [];
        if (/(black|navy|charcoal)/.test(color)) hits.push('polished color');
        if (/(blazer|trouser|jean|heel|boot)/.test(cat)) hits.push('sharp silhouette');
        if (/(cotton|wool|twill|denim)/.test(fabric)) hits.push('structured fabric');
        if (hits.length) reasons.push(`fits your “confident” mood (${hits.join(', ')})`);
        break;
      }
      case 'sexy': {
        const hits = [];
        if (/(black|red|white)/.test(color)) hits.push('bold color');
        if (/(dress|skirt|top|heel)/.test(cat)) hits.push('elevated category');
        if (b != null && b >= 3 && warm != null && warm <= 3) hits.push('cool & breathable');
        if (hits.length) reasons.push(`fits your “sexy” mood (${hits.join(', ')})`);
        break;
      }
      case 'chill': {
        const hits = [];
        if (/(tee|t[-\s]?shirt|tank|short|sneaker|hoodie)/.test(cat)) hits.push('casual basics');
        if (/(cotton|poly|jersey)/.test(fabric)) hits.push('easy fabric');
        if (hits.length) reasons.push(`fits your “chill” mood (${hits.join(', ')})`);
        break;
      }
      case 'cozy': {
        const hits = [];
        if (/(sweater|cardigan|hoodie|fleece)/.test(cat)) hits.push('snug layer');
        if (/(wool|cashmere|fleece)/.test(fabric)) hits.push('soft/warm texture');
        if (warm != null && warm >= 4) hits.push('high warmth');
        if (/(cream|beige|brown|olive|navy|charcoal)/.test(color)) hits.push('calm palette');
        if (hits.length) reasons.push(`fits your “cozy” mood (${hits.join(', ')})`);
        break;
      }
      default: break;
    }

    // Occasion nudge (short)
    if (info.occasion && info.occasion !== 'none') {
      if (/(work)/.test(info.occasion) && /(blazer|trouser|shirt|blouse|loafer|heel)/.test(cat)) {
        reasons.push('appropriate for work');
      }
      if (/(date|party)/.test(info.occasion) && /(dress|skirt|heel|boot|top)/.test(cat)) {
        reasons.push('good match for going out');
      }
      if (/formal/.test(info.occasion) && /(dress|blazer|trouser|heel|oxford)/.test(cat)) {
        reasons.push('suited to formal dress');
      }
      if (/outdoors/.test(info.occasion) && /(boot|sneaker|jacket|parka|fleece|shell)/.test(cat)) {
        reasons.push('geared for outdoors');
      }
      if (/casual/.test(info.occasion) && /(tee|jean|hoodie|sneaker)/.test(cat)) {
        reasons.push('easy to throw on');
      }
    }

    if (reasons.length === 0) {
      return `A solid match for today's ${info.condition} and your “${info.mood}” mood${info.occasion !== 'none' ? ` (${info.occasion})` : ''}.`;
    }
    return `Because ${reasons[0]}${reasons.slice(1).map(r => `, ${r}`).join('')}.`;
  }

  async function explainGarment(g) {
    if (!g) return;
    if (whyMap[g.id]) { // toggle off if already shown
      setWhyMap(prev => { const n = { ...prev }; delete n[g.id]; return n; });
      return;
    }
    try {
      setWhyBusy(p => ({ ...p, [g.id]: true }));
      const { data } = await supabase.functions.invoke('ai-garment', {
        body: {
          explain: true,
          garment: {
            name: g.name, color: g.color, category: g.category,
            fabric: g.fabric, weight: g.weight,
            breathability: g.breathability, warmth: g.warmth
          },
          weather: wxBrief()
        }
      });
      let text = data?.why || data?.explanation || '';
      if (!text) text = buildLocalWhy(g);
      setWhyMap(p => ({ ...p, [g.id]: text }));
    } catch {
      setWhyMap(p => ({ ...p, [g.id]: buildLocalWhy(g) }));
    } finally {
      setWhyBusy(p => { const n = { ...p }; delete n[g.id]; return n; });
    }
  }

  function openZoomForGarment(g) {
    if (!g?.image_url) return;
    setZoomSrc(g.image_url);
    const capBits = [g.name].concat([g.color, g.category].filter(Boolean));
    setZoomCaption(capBits.join(' • '));
    setZoomOpen(true);
  }

  function bucketOf(g) {
    const cat = (g.category || '').toLowerCase();
    if (/shoe|boot|sandal|sneaker|heel|loafer|flat/.test(cat)) return 'Shoes';
    if (/coat|jacket|hood|parka|cardigan|blazer|sweater|fleece/.test(cat)) return 'Layers';
    if (/pant|jean|trouser|skirt|short|bottom/.test(cat)) return 'Bottoms';
    if (/top|tee|t[-\s]?shirt|tank|blouse|shirt|polo|dress/.test(cat)) return 'Tops';
    return 'Accessories';
  }

  function BucketsView({ items, minScore, limitPerBucket = 10 }) {
    const elig = items.filter(g => g._score >= minScore);
    const groups = { Tops: [], Bottoms: [], Layers: [], Shoes: [], Accessories: [] };
    for (const g of elig) {
      const b = bucketOf(g);
      if (!groups[b]) groups[b] = [];
      groups[b].push(g);
    }
    for (const k of Object.keys(groups)) {
      groups[k].sort((a,b) => b._score - a._score);
      groups[k] = groups[k].slice(0, limitPerBucket);
    }
    const sections = Object.keys(groups).map(title => ({ title, data: groups[title] }))
      .filter(s => s.data.length);

    return (
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        renderSectionHeader={({ section: { title } }) => (
          <Text style={{ paddingHorizontal: 12, paddingTop: 12, fontWeight: '700' }}>{title}</Text>
        )}
        renderItem={({ item }) => renderCard({ item })}
        contentContainerStyle={{ paddingBottom: 24 }}
        ListEmptyComponent={<Text style={{ marginTop: 20, alignSelf: 'center' }}>No matches above threshold.</Text>}
      />
    );
  }

  function colorForGarmentId(id) {
    const g = garments?.find(x => x.id === id);
    return g?.color ?? null;
  }

  // ── Actions
  async function markWorn(garment) {
    if (!session?.user || !closet) return;
    try {
      await saveWornToday({
        userId: session.user.id,
        garmentId: garment.id,
        closetId: closet.id,
        context: {
          temp: wx?.temp ?? null,
          season:
            wx?.temp <= (units === 'metric' ? 5 : 41) ? 'winter' :
            wx?.temp <= (units === 'metric' ? 15 : 59) ? 'spring' :
            wx?.temp <= (units === 'metric' ? 25 : 77) ? 'summer' : 'hot',
          occasion,
          mood,
        },
      });
      setCounts(prev => ({ ...prev, [garment.id]: (prev[garment.id] || 0) + 1 }));
      Alert.alert('Saved', `Marked "${garment.name}" as worn today.`);
    } catch (e) {
      Alert.alert('Save error', e.message);
    }
  }

  async function saveOutfit() {
    if (!session?.user || !closet) return;
    if (!outfit.length) return;
    try {
      for (const gid of outfit) {
        await saveWornToday({
          userId: session.user.id,
          garmentId: gid,
          closetId: closet.id,
          context: { temp: wx?.temp ?? null, mood, occasion, occasion_type: 'outfit' },
        });
      }
      Alert.alert('Outfit saved', `Marked ${outfit.length} items as worn today.`);
      setOutfit([]);
    } catch (e) {
      Alert.alert('Save error', e.message);
    }
  }

  async function saveAsTemplate() {
    if (!session?.user || !closet) return;
    if (!outfit.length) return;

    const defaultName = `Outfit ${new Date().toLocaleDateString()}`;
    if (Platform.OS === 'ios' && Alert.prompt) {
      Alert.prompt(
        'Name this outfit',
        'Give your outfit a name (e.g., “Business Casual #1”).',
        [
          { text: 'Cancel', style: 'cancel' },
          {
            text: 'Save',
            onPress: async (val) => {
              const finalName = (val || '').trim() || defaultName;
              try {
                await createOutfitTemplate({
                  userId: session.user.id,
                  closetId: closet.id,
                  name: finalName,
                  garmentIds: outfit,
                });
                Alert.alert('Saved', `Outfit “${finalName}” created.`);
                setOutfit([]);
              } catch (e) {
                Alert.alert('Save error', e.message);
              }
            }
          }
        ],
        'plain-text'
      );
    } else {
      try {
        await createOutfitTemplate({
          userId: session.user.id,
          closetId: closet.id,
          name: defaultName,
          garmentIds: outfit,
        });
        Alert.alert('Saved', `Outfit “${defaultName}” created.`);
        setOutfit([]);
      } catch (e) {
        Alert.alert('Save error', e.message);
      }
    }
  }

  async function saveSnapshot() {
    if (!session?.user) return;
    try {
      const source =
        wx?.source && ['gps','zip','manual','unknown'].includes(wx.source)
          ? wx.source
          : (zip?.trim() ? 'zip' : 'gps');

      await saveRecoSnapshot({
        userId: session.user.id,
        mood,
        occasion,
        wx: {
          city: wx?.city || '',
          units,
          temp: wx?.feelsLike ?? wx?.temp ?? null,
          source
        },
        top: topFiltered.top,
        outfitIds: outfit
      });
      Alert.alert('Saved', 'Recommendation snapshot saved to History.');
    } catch (e) {
      Alert.alert('Save error', String(e.message || e));
    }
  }

  async function loadRecentOutfits() {
    if (!closet) return;
    try {
      const rows = await listOutfits({ closetId: closet.id });
      setRecentOutfits(rows.slice(0, 5));
      rows.slice(0, 5).forEach(o => {
        if (!outfitPreviews[o.id]) loadOutfitPreview(o.id);
      });
    } catch (e) {
      Alert.alert('Load error', e.message);
    }
  }

  async function wearOutfit(outfitId) {
    if (!session?.user || !closet) return;
    try {
      const items = await getOutfitItems(outfitId);
      const ids = items.map(x => x.garment_id);
      for (const gid of ids) {
        await saveWornToday({
          userId: session.user.id,
          garmentId: gid,
          closetId: closet.id,
          context: { occasion: 'outfit-template', temp: wx?.temp ?? null, mood, occasion },
        });
      }
      Alert.alert('Saved', `Marked ${ids.length} items as worn today.`);
    } catch (e) {
      Alert.alert('Save error', e.message);
    }
  }

  function autoPickOutfit() {
    const pool = (scored || []).filter(g => g._score >= minScore && !g._blocked);

    const isDress  = g => /(dress|jumpsuit)/i.test(g.category || '');
    const isTop    = g => /(top|tee|t[-\s]?shirt|tank|blouse|shirt|polo|sweater|cardigan)/i.test(g.category || '');
    const isBottom = g => /(pant|jean|trouser|skirt|short)/i.test(g.category || '');
    const isLayer  = g => /(coat|jacket|blazer|hood|parka|cardigan|sweater|fleece)/i.test(g.category || '');
    const isShoe   = g => /(shoe|boot|sandal|sneaker|heel|loafer|flat|oxford)/i.test(g.category || '');

    const pick = (arr, pred) => arr.find(pred);

    const tF = (units === 'metric'
      ? Math.round((wx?.feelsLike ?? wx?.temp ?? 70) * 9/5 + 32)
      : (wx?.feelsLike ?? wx?.temp ?? 70));
    const needLayer = tF < 60 || /rain|drizzle|snow/i.test(wx?.condition || '');

    const dress = pick(pool, isDress);
    let top = null, bottom = null;
    if (!dress) {
      top = pick(pool, isTop);
      bottom = pick(pool.filter(g => g.id !== top?.id), isBottom);
    }

    let layer = null;
    if (needLayer) {
      const remaining = pool.filter(g => ![dress?.id, top?.id, bottom?.id].includes(g.id));
      layer = pick(remaining, isLayer);
    }

    // Shoes — bias by occasion
    let shoe = null;
    const remaining2 = pool.filter(g => ![dress?.id, top?.id, bottom?.id, layer?.id].includes(g.id));
    const prefer = (pred) => pick(remaining2, pred) || pick(remaining2, isShoe);

    if (occasion === 'formal' || occasion === 'work') {
      shoe = prefer(g => /(heel|oxford|loafer)/i.test(g.category || ''));
    } else if (occasion === 'date' || occasion === 'party') {
      shoe = prefer(g => /(heel|sleek|boot)/i.test(g.category || ''));
    } else if (occasion === 'outdoors') {
      shoe = prefer(g => /(boot|sneaker)/i.test(g.category || ''));
    } else {
      // weather-driven defaults
      if (tF < 45 || /snow|rain/i.test(wx?.condition || '')) {
        shoe = prefer(g => /boot/i.test(g.category || ''));
      } else if (tF > 80) {
        shoe = prefer(g => /sandal/i.test(g.category || ''));
      } else {
        shoe = prefer(g => /sneaker|loafer|flat/i.test(g.category || ''));
      }
    }

    const sel = [dress, top, bottom, layer, shoe].filter(Boolean);
    setSuggested(sel);
    setOutfit(sel.map(x => x.id));
    if (!outfitToggled) setShowOutfit(true);
  }

  async function loadOutfitPreview(outfitId) {
    if (outfitPreviews[outfitId]?.loading) return;
    setOutfitPreviews(prev => ({ ...prev, [outfitId]: { ...(prev[outfitId]||{}), loading: true } }));
    try {
      const items = await getOutfitItems(outfitId);
      const ids = items.map(x => x.garment_id ?? x.id ?? x.garmentId).filter(Boolean);
      const colors = ids
        .map(id => colorForGarmentId(id))
        .map((c, i) => c ?? items[i]?.color ?? null)
        .filter(Boolean)
        .slice(0, 8);
      setOutfitPreviews(prev => ({ ...prev, [outfitId]: { colors, count: items.length, loading: false } }));
    } catch (e) {
      setOutfitPreviews(prev => ({ ...prev, [outfitId]: { colors: [], count: 0, loading: false } }));
    }
  }

  // Outfit explanation
  function buildLocalOutfitWhy(items) {
    if (!items?.length) return '';
    const colors = items.map(g => (g.color || '').toLowerCase()).filter(Boolean);
    const cats = items.map(g => g.category || '').filter(Boolean);
    const info = wxBrief();
    const bits = [];
    if (colors.length) bits.push(`colors play well together (${colors.join(', ')})`);
    if (cats.some(c => /coat|jacket|sweater|hood|fleece|parka/i.test(c)) && info.tempF < 60) bits.push('includes a layer for the cooler temps');
    if (cats.some(c => /sandal|sneaker|boot|heel|loafer/i.test(c))) bits.push('appropriate footwear for the plan');
    bits.push(`tuned for ${info.condition} and a “${mood}” mood${occasion !== 'none' ? ` (${occasion})` : ''}`);
    return `This outfit works because ${bits.join(', ')}.`;
  }

  async function explainOutfit() {
    if (!suggested?.length) return;
    try {
      setOutfitWhyBusy(true);
      const lite = suggested.map(g => ({
        name: g.name, color: g.color, category: g.category,
        fabric: g.fabric, weight: g.weight,
        breathability: g.breathability, warmth: g.warmth
      }));
      const { data } = await supabase.functions.invoke('ai-garment', {
        body: { explain_outfit: true, items: lite, weather: wxBrief() }
      });
      let text = data?.why || data?.explanation || '';
      if (!text) text = buildLocalOutfitWhy(suggested);
      setOutfitWhy(text);
    } catch {
      setOutfitWhy(buildLocalOutfitWhy(suggested));
    } finally {
      setOutfitWhyBusy(false);
    }
  }

  // ── Render helpers
  const renderCard = ({ item }) => {
    const selected = outfit.includes(item.id);
    const dim = (item._worn30d ?? 0) > 0;

    const toggleSelect = () => {
      setOutfit(curr =>
        curr.includes(item.id)
          ? curr.filter(id => id !== item.id)
          : [...curr, item.id]
      );
    };

    return (
      <View style={[styles.card, dim && styles.cardDim, selected && { borderColor: '#2a9d8f', borderWidth: 2 }]}>
        <TouchableOpacity onPress={() => openZoomForGarment(item)} activeOpacity={0.9}>
          <GImage
            key={item.image_url}
            source={ item.image_url ? { uri: item.image_url } : require('../assets/garment_square.png') }
            style={[styles.img, (dim || selected) && { opacity: 0.8 }]}
            contentFit="cover"
            cachePolicy="none"
          />
        </TouchableOpacity>

        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap' }}>
            <Text style={[styles.name, dim && styles.nameDim]}>{item.name}</Text>
            {Number.isFinite(counts[item.id]) && counts[item.id] > 0 && (
              <Text style={styles.count}>{`${counts[item.id]}× (30d)`}</Text>
            )}
          </View>

          <View style={{ flexDirection:'row', alignItems:'center', gap:6 }}>
            <ColorChip name={item.color} size={12} />
            <Text style={[styles.meta, dim && styles.metaDim]}>
              {item.category || '—'} • {item.color || '—'}
              {item.fabric ? ` • ${item.fabric}` : ''}
              {item.weight ? ` • ${item.weight}` : ''}
              {Number.isFinite(item.breathability) ? ` • B${item.breathability}` : ''}
              {Number.isFinite(item.warmth) ? ` • W${item.warmth}` : ''}
              {dim ? ' • worn recently' : ''}
            </Text>
          </View>

          {!!item.description && (
            <Text numberOfLines={2} style={{ color:'#4B5563', marginTop: 2, fontStyle: 'italic' }}>
              {item.description}
            </Text>
          )}

          {!!whyMap[item.id] && (
            <Text style={{ color:'#374151', backgroundColor:'#F3F4F6', padding:8, borderRadius:8, marginBottom:6 }}>
              {whyMap[item.id]}
            </Text>
          )}

          <View style={{ flexDirection: 'row', gap: 10, flexWrap:'wrap' }}>
            <TouchableOpacity onPress={() => markWorn(item)} style={styles.btn}>
              <Text style={styles.btnText}>Wore this</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={toggleSelect}
              style={[styles.btn, { backgroundColor: selected ? '#e76f51' : '#264653' }]}
            >
              <Text style={styles.btnText}>{selected ? 'Remove from Outfit' : 'Add to Outfit'}</Text>
            </TouchableOpacity>

            <TouchableOpacity
              onPress={() => explainGarment(item)}
              style={[styles.btn, { backgroundColor: '#4b5563' }]}
              disabled={!!whyBusy[item.id]}
            >
              <Text style={styles.btnText}>{whyBusy[item.id] ? 'Why…' : (whyMap[item.id] ? 'Hide why' : 'Why?')}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  // ── UI
  if (!session) return <View style={styles.center}><Text>Sign in on the Closet tab first.</Text></View>;
  if (loading)  return <View style={styles.center}><ActivityIndicator /></View>;

  return (
    <View style={{ flex: 1, padding: 12 }}>
      <Text style={styles.title}>Weather-aware picks</Text>

      {/* Controls */}
      <View style={styles.row}>
        <TextInput
          style={[styles.input, { flex: 1 }]}
          placeholder="ZIP (e.g., 10001)"
          keyboardType="number-pad"
          value={zip}
          onChangeText={setZip}
        />
        <Button title="Use ZIP" onPress={() => getByZip(zip)} />
        <View style={{ width: 8 }} />
        <Button title="Use GPS" onPress={() => getByGPS()} />
        <View style={{ width: 8 }} />
        <TouchableOpacity onPress={toggleUnits} style={styles.unitsBtn}>
          <Text style={{ fontWeight: '700' }}>{units === 'metric' ? '°C' : '°F'}</Text>
        </TouchableOpacity>
      </View>

      {/* Weather summary */}
      {loadingWx ? (
        <View style={[styles.row, { marginTop: 8 }]}><ActivityIndicator /></View>
      ) : wx ? (
        <View style={{ marginTop: 8 }}>
          <Text style={{ fontSize: 16 }}>
            {wx.city ? `${wx.city} • ` : ''}{wx.temp}°{units === 'metric' ? 'C' : 'F'}
            <Text style={{ color: '#6b7280' }}> (feels {wx.feelsLike}°)</Text>
            {' • '}
            {wx.description}
            {' • '}
            <Text style={{ color: '#6b7280' }}>
              H {wx.hi}° / L {wx.lo}°
            </Text>
            {' • '}
            <Text style={{ fontWeight: '700' }}>Mood: {mood}</Text>
            {' • '}
            <Text style={{ fontWeight: '700' }}>Occasion: {occasion}</Text>
          </Text>
          {!!wx.sunrise && !!wx.sunset && (
            <Text style={{ color: '#6b7280', marginTop: 2 }}>
              Sunrise {fmtTime(wx.sunrise)} • Sunset {fmtTime(wx.sunset)}
            </Text>
          )}
          {!!fallbackNote && (
            <Text style={{ backgroundColor: '#fff9e6', borderColor: '#f5d565', borderWidth: 1, padding: 6, borderRadius: 8, marginTop: 6, color: '#7a5e00' }}>
              {fallbackNote}
            </Text>
          )}
        </View>
      ) : null}

      {/* Insights (collapsible) */}
      <SectionHeader
        title="Insights"
        isOpen={panels.insights}
        onToggle={() => togglePanel('insights')}
        right={<Text style={{ color:'#111', fontWeight:'700' }}>See all</Text>}
      />
      {panels.insights && (
        <InsightsPanel
          total={insights.total}
          worn={insights.worn}
          unworn={insights.unworn}
          since={insights.sinceDate}
          topWorn={insights.topWorn}
          byCategory={insights.byCategory}
          onSeeAll={() => Alert.alert('Coming soon', 'Detailed rotation report view')}
        />
      )}

      {/* Mood + quick occasion row */}
      <View style={[styles.row, { flexWrap: 'wrap', gap: 8, marginTop: 10 }]}>
        <MoodChips mood={mood} setMood={setMoodSafe} onChange={setMoodSafe} />
        <OccasionChips occasion={occasion} setOccasion={setOccasionSafe} styles={styles} />
        <View style={{ width: 8 }} />
        <TouchableOpacity onPress={autoPickOutfit} style={[styles.pillBtn, { backgroundColor: '#264653' }]}>
          <Text style={{ color:'#fff', fontWeight:'700' }}>Suggest Outfit</Text>
        </TouchableOpacity>
        <TouchableOpacity onPress={saveSnapshot} style={[styles.pillBtn, { backgroundColor:'#1f2937' }]}>
          <Text style={{ color:'#fff', fontWeight:'700' }}>Save snapshot</Text>
        </TouchableOpacity>
      </View>

      {/* Occasion chips */}
      <View style={[styles.row, { flexWrap: 'wrap', gap: 8, marginTop: 8 }]}>
        {OCCASION_OPTIONS.map(opt => {
          const active = occasion === opt.key;
          return (
            <TouchableOpacity
              key={opt.key}
              onPress={() => setOccasionSafe(opt.key)}
              style={[styles.chip, active && styles.chipActive]}
            >
              <Text style={[styles.chipText, active && { color:'#fff' }]}>{opt.label}</Text>
            </TouchableOpacity>
          );
        })}
      </View>

      {/* Recommend controls */}
      <View style={[styles.row, { marginTop: 10 }]}>
        <TouchableOpacity onPress={() => setMode(m => m === 'top' ? 'buckets' : 'top')}
                          style={styles.pillBtn}>
          <Text style={{ fontWeight: '700' }}>
            {mode === 'top' ? 'Buckets view' : 'Top list'}
          </Text>
        </TouchableOpacity>

        <View style={{ width: 8 }} />

        <TouchableOpacity onPress={() => setMinScore(m => Math.max(0, m - 1))} style={styles.pillBtnSm}>
          <Text>Min-score −</Text>
        </TouchableOpacity>
        <Text style={{ marginHorizontal: 6 }}>≥ {minScore}</Text>
        <TouchableOpacity onPress={() => setMinScore(m => Math.min(5, m + 1))} style={styles.pillBtnSm}>
          <Text>Min-score +</Text>
        </TouchableOpacity>

        <View style={{ width: 8 }} />

        <TouchableOpacity onPress={() => setLimit(n => Math.max(5, n - 5))} style={styles.pillBtnSm}>
          <Text>Limit −</Text>
        </TouchableOpacity>
        <Text style={{ marginHorizontal: 6 }}>{limit}</Text>
        <TouchableOpacity onPress={() => setLimit(n => Math.min(50, n + 5))} style={styles.pillBtnSm}>
          <Text>Limit +</Text>
        </TouchableOpacity>
      </View>

      {/* Recommendations (collapsible) */}
      <SectionHeader
        title="Recommendations"
        isOpen={panels.recs}
        onToggle={() => togglePanel('recs')}
      />
      {panels.recs && (
        <>
          {mode === 'top' ? (
            <>
              <FlatList
                data={topFiltered.top}
                keyExtractor={(item) => item.id}
                contentContainerStyle={styles.listContent}
                ListEmptyComponent={<Text style={{ marginTop: 20 }}>No strong matches. Loosen min-score or add attributes.</Text>}
                renderItem={renderCard}
              />

              {!!topFiltered.lower.length && (
                <View style={{ marginTop: compact ? 4 : 6 }}>
                  <SectionHeader
                    title="Also consider"
                    isOpen={showLower}
                    onToggle={() => setShowLower(s => !s)}
                  />
                  {showLower && (
                    <FlatList
                      data={topFiltered.lower}
                      keyExtractor={(item) => item.id + ':low'}
                      contentContainerStyle={{ paddingBottom: 24 }}
                      renderItem={renderCard}
                    />
                  )}
                </View>
              )}
            </>
          ) : (
            <BucketsView items={scored} minScore={minScore} limitPerBucket={10} />
          )}
        </>
      )}

      {/* Suggested outfit (collapsible) */}
      {suggested.length > 0 && (
        <View style={styles.outfitSection}>
          <SectionHeader
            title="Suggested outfit"
            isOpen={showOutfit}
            onToggle={() => {
              setShowOutfit(v => !v);
              setOutfitToggled(true); // remember the user’s choice
            }}
          />

          {showOutfit && (
            <>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {suggested.map(g => (
                  <View key={g.id} style={{ width: 90 }}>
                    <GImage
                      source={ g.image_url ? { uri: g.image_url } : require('../assets/garment_square.png') }
                      style={styles.suggestThumb}
                      contentFit="cover"
                      cachePolicy="none"
                    />
                    <View style={{ flexDirection:'row', alignItems:'center', gap:4, marginTop: 2 }}>
                      <ColorChip name={g.color} size={10} />
                      <Text numberOfLines={1} style={{ fontSize: 12 }}>{g.name}</Text>
                    </View>
                  </View>
                ))}
              </View>

              {!!outfitWhy && (
                <Text style={{ color:'#374151', backgroundColor:'#F3F4F6', padding:8, borderRadius:8, marginTop:8 }}>
                  {outfitWhy}
                </Text>
              )}

              <View style={{ flexDirection: 'row', gap: 10, marginTop: 10 }}>
                <TouchableOpacity onPress={saveOutfit} style={[styles.pillBtn, { backgroundColor: '#2a9d8f' }]}>
                  <Text style={{ color:'#fff', fontWeight:'700' }}>Wear this outfit</Text>
                </TouchableOpacity>
                <TouchableOpacity onPress={saveAsTemplate} style={[styles.pillBtn, { backgroundColor: '#1f2937' }]}>
                  <Text style={{ color:'#fff', fontWeight:'700' }}>Save as named outfit</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={explainOutfit}
                  style={[styles.pillBtn, { backgroundColor: '#4b5563' }]}
                  disabled={outfitWhyBusy}
                >
                  <Text style={{ color:'#fff', fontWeight:'700' }}>
                    {outfitWhyBusy ? 'Explaining…' : (outfitWhy ? 'Refresh why' : 'Why this outfit?')}
                  </Text>
                </TouchableOpacity>
              </View>
            </>
          )}
        </View>
      )}

      {/* Saved outfits (collapsible) */}
      <SectionHeader
        title="Saved outfits"
        isOpen={panels.outfits}
        onToggle={() => togglePanel('outfits')}
      />
      {panels.outfits && (
        <View style={{ paddingHorizontal: 12, paddingBottom: 16 }}>
          <TouchableOpacity onPress={loadRecentOutfits} style={[styles.pillBtn, { alignSelf: 'flex-start' }]}>
            <Text style={{ fontWeight: '700' }}>Load saved outfits</Text>
          </TouchableOpacity>

          {recentOutfits?.map(o => (
            <View key={o.id} style={{ paddingVertical: 6 }}>
              <Text style={{ fontWeight: '600' }}>{o.name}</Text>

              {/* mini color chips preview */}
              <View style={{ flexDirection:'row', alignItems:'center', gap:6, marginTop:4 }}>
                {(outfitPreviews[o.id]?.colors ?? []).map((c, idx) => (
                  <ColorChip key={`${o.id}:${idx}`} name={c} size={10} />
                ))}
                {outfitPreviews[o.id]?.loading && (
                  <Text style={{ color:'#9CA3AF', fontSize:12 }}>preview…</Text>
                )}
                {!!outfitPreviews[o.id]?.count && (
                  <Text style={{ color:'#6B7280', fontSize:12 }}>
                    {outfitPreviews[o.id].count} item{outfitPreviews[o.id].count === 1 ? '' : 's'}
                  </Text>
                )}
              </View>
              <TouchableOpacity onPress={() => wearOutfit(o.id)} style={[styles.btn, { marginTop: 6 }]}>
                <Text style={styles.btnText}>Wear this outfit today</Text>
              </TouchableOpacity>
            </View>
          ))}
        </View>
      )}

      {/* Save chosen outfit CTA */}
      {outfit.length > 0 && (
        <>
          <TouchableOpacity onPress={saveOutfit} style={styles.primaryCta}>
            <Text style={styles.primaryCtaText}>Save Outfit (mark worn today)</Text>
          </TouchableOpacity>

          <TouchableOpacity onPress={saveAsTemplate} style={[styles.primaryCta, { backgroundColor: '#1f2937' }]}>
            <Text style={styles.primaryCtaText}>Save as Named Outfit…</Text>
          </TouchableOpacity>
        </>
      )}

      {/* Zoom modal */}
      <ZoomableImageModal
        visible={zoomOpen}
        src={zoomSrc}
        caption={zoomCaption}
        onClose={() => setZoomOpen(false)}
      />
    </View>
  );
}

// ───────────────────────────────────────────────────────────────────────────────
// Styles
// ───────────────────────────────────────────────────────────────────────────────
const makeStyles = (compact) => StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },

  title: { fontSize: compact ? 17 : 18, fontWeight: '600' },

  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: compact ? 6 : 8,
    marginTop: compact ? 6 : 8,
  },

  input: {
    borderWidth: 1,
    borderColor: '#ccc',
    borderRadius: 8,
    padding: compact ? 9 : 10,
  },

  unitsBtn: {
    paddingHorizontal: compact ? 8 : 10,
    paddingVertical: compact ? 6 : 8,
    backgroundColor: '#eee',
    borderRadius: 8,
  },

  pillBtn: { paddingHorizontal: compact ? 10 : 12, paddingVertical: compact ? 7 : 8, backgroundColor: '#eee', borderRadius: 999 },
  pillBtnSm: { paddingHorizontal: compact ? 8 : 10, paddingVertical: compact ? 5 : 6, backgroundColor: '#f3f4f6', borderRadius: 999 },

  chip: { paddingHorizontal: compact ? 10 : 12, paddingVertical: compact ? 6 : 7, backgroundColor: '#f3f4f6', borderRadius: 999 },
  chipActive: { backgroundColor: '#2a9d8f' },
  chipText: { fontWeight: '700', color: '#111827' },

  card: {
    flexDirection: 'row',
    gap: compact ? 8 : 12,
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: compact ? 8 : 12,
    marginBottom: compact ? 10 : 12,
  },
  cardDim: { opacity: 0.85 },

  img: {
    width: compact ? 60 : 72,
    height: compact ? 60 : 72,
    borderRadius: 10,
    backgroundColor: '#eee',
  },

  name: { fontSize: compact ? 15 : 16, fontWeight: '600' },
  nameDim: { color: '#444' },

  meta: { color: '#666', marginBottom: compact ? 4 : 6 },
  metaDim: { color: '#7b7b7b' },

  btn: {
    paddingVertical: compact ? 7 : 8,
    paddingHorizontal: compact ? 10 : 12,
    backgroundColor: '#2a9d8f',
    alignSelf: 'flex-start',
    borderRadius: 8,
  },
  btnText: { color: '#fff', fontWeight: '600' },

  count: { marginLeft: compact ? 6 : 8, color: '#9CA3AF', fontWeight: '600' },

  listContent: { paddingVertical: compact ? 8 : 12 },

  outfitSection: {
    marginTop: compact ? 4 : 6,
    padding: compact ? 10 : 12,
    borderTopWidth: 1,
    borderColor: '#eee',
  },
  suggestThumb: {
    width: compact ? 76 : 90,
    height: compact ? 76 : 90,
    borderRadius: 8,
    backgroundColor: '#eee',
  },

  primaryCta: {
    margin: compact ? 10 : 12,
    padding: compact ? 14 : 16,
    backgroundColor: '#2a9d8f',
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryCtaText: { color: '#fff', fontWeight: '700' },
});
