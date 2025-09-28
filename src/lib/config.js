// src/lib/config.js
import Constants from 'expo-constants';

// Prefer public runtime env first (EAS), then app.config extras, then empty.
export const OPENWEATHER_KEY =
  process.env.EXPO_PUBLIC_OPENWEATHER_KEY ||
  Constants?.expoConfig?.extra?.EXPO_PUBLIC_OPENWEATHER_KEY ||
  Constants?.expoConfig?.extra?.openweatherKey ||
  '';
