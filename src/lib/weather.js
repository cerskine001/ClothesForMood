// lib/weather.js
// lastUpdated: 2025-09-17
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';

const BASE = 'https://api.openweathermap.org/data/2.5/weather';
const CACHE_TTL_MS = 10 * 60 * 1000;
const CACHE_PREFIX = 'wx:';

function readApiKey() {
  return (
    Constants?.expoConfig?.extra?.openweatherKey ||
    Constants?.manifest?.extra?.openweatherKey ||
    process.env.EXPO_PUBLIC_OPENWEATHER_KEY ||
    process.env.EXPO_PUBLIC_openweatherKey ||
    ''
  );
}

function toLocalTime(ms, timeZone) {
  if (!ms) return null;
  const d = new Date(ms);
  const opt = { hour: 'numeric', minute: '2-digit' };
  return d.toLocaleTimeString([], timeZone ? { ...opt, timeZone } : opt);
}

function cacheKeyFor({ zip, country, lat, lon, units }) {
  const keyPart = zip ? `zip:${zip},${country}` : `geo:${Number(lat).toFixed(3)},${Number(lon).toFixed(3)}`;
  return `${CACHE_PREFIX}${keyPart}:${units}`;
}

async function readCache(key) {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? JSON.parse(raw) : null; // { fetchedAt, data }
  } catch { return null; }
}

async function writeCache(key, data) {
  try { await AsyncStorage.setItem(key, JSON.stringify(data)); } catch {}
}

function normalize(j, units, tz) {
  const sunrise = j.sys?.sunrise ? j.sys.sunrise * 1000 : null;
  const sunset  = j.sys?.sunset  ? j.sys.sunset  * 1000 : null;
  return {
    city: j.name || '',
    temp: Math.round(j.main?.temp ?? 0),
    feelsLike: Math.round(j.main?.feels_like ?? 0),
    hi: Math.round(j.main?.temp_max ?? 0),
    lo: Math.round(j.main?.temp_min ?? 0),
    description: j.weather?.[0]?.description || '',
    condition: j.weather?.[0]?.main || '',
    humidity: j.main?.humidity ?? null,
    sunrise,
    sunset,
    sunriseLocal: toLocalTime(sunrise, tz),
    sunsetLocal:  toLocalTime(sunset, tz),
    units,
    unitsSymbol: units === 'metric' ? 'C' : 'F',
  };
}

/**
 * fetchWeather({ zip, country='US', lat, lon, units='imperial', tz })
 */
export async function fetchWeather({ zip, country = 'US', lat, lon, units = 'imperial', tz }) {
  const apiKey = readApiKey();
  if (!apiKey) throw new Error('OpenWeather API key missing.');
  const key = cacheKeyFor({ zip, country, lat, lon, units });
  const now = Date.now();

  // 1) Fresh cache (<= TTL)
  const cached = await readCache(key);
  if (cached?.fetchedAt && now - cached.fetchedAt < CACHE_TTL_MS && cached.data) {
    return { ...cached.data, source: 'cache', fetchedAt: cached.fetchedAt };
  }

  // 2) Live fetch
  const query = zip ? `zip=${encodeURIComponent(`${zip},${country}`)}` : `lat=${lat}&lon=${lon}`;
  const url = `${BASE}?${query}&appid=${apiKey}&units=${units}`;

  try {
    const res = await fetch(url);
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`Weather ${res.status}: ${text}`);
    }
    const j = await res.json();
    const data = normalize(j, units, tz);
    const wrapped = { fetchedAt: now, data };
    await writeCache(key, wrapped);
    return { ...data, source: 'live', fetchedAt: now };
  } catch (err) {
    // 3) Fallback to ANY cached value (stale) if available
    if (cached?.data) {
      return {
        ...cached.data,
        source: 'stale-cache',
        fetchedAt: cached.fetchedAt,
        error: String(err?.message || err),
      };
    }
    // No cache at all—surface the error
    throw err;
  }
}
