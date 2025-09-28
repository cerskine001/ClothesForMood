// app.config.js
// Last updated: 2025-09-16
// Reads secrets from env so nothing sensitive lives in source control.

import 'dotenv/config';

const {
  SUPABASE_URL,
  SUPABASE_ANON_KEY,
  OPENWEATHER_KEY,
} = process.env;

export default {
  expo: {
    name: 'ClothesForMood',
    slug: 'clothes-for-mood',
    scheme: 'clothesformood',
    version: '1.0.0',
    orientation: 'portrait',
    icon: './src/assets/icon.png',
    userInterfaceStyle: 'light',


    jsEngine: 'hermes',

    plugins: [
  ['expo-build-properties', { android: { newArchEnabled: true } }],
  'expo-dev-client'
],

    splash: {
      image: './src/assets/splash-icon.png',
      resizeMode: 'contain',
      backgroundColor: '#ffffff',
    },

    ios: {
      bundleIdentifier: 'com.anonymous.clothesformood',
      supportsTablet: true,
      infoPlist: {
        NSCameraUsageDescription: 'Take garment photos for your closet',
        NSPhotoLibraryUsageDescription: 'Pick garment photos from your library',
        NSPhotoLibraryAddUsageDescription: 'Save processed garment photos',
        NSLocationWhenInUseUsageDescription:
          'Used to fetch local weather for outfit recommendations',
        NSMicrophoneUsageDescription:
          'This app uses the microphone for voice queries.',
        NSSpeechRecognitionUsageDescription:
          'This app uses speech recognition to transcribe your voice.',
      },
    },

    android: {
      package: 'com.anonymous.clothesformood',
      edgeToEdgeEnabled: true,
      permissions: [
        'CAMERA',
        'ACCESS_COARSE_LOCATION',
        'ACCESS_FINE_LOCATION',
        'RECORD_AUDIO',
	'INTERNET',
      ],
      adaptiveIcon: {
        foregroundImage: './src/assets/adaptive-icon.png',
        backgroundColor: '#ffffff',
      },
    },

    web: { favicon: './src/assets/favicon.png' },

    extra: {
      // Read from env/EAS secrets at build time:
      supabaseUrl: SUPABASE_URL,
      supabaseAnonKey: SUPABASE_ANON_KEY,
      openweatherKey: OPENWEATHER_KEY,

      // NEW: link this repo to your EAS project
      eas: {
        projectId: '6c37a606-4ae0-47b1-b09b-c603b056f073',
      },

      _meta: {
        lastUpdated: '2025-09-16',
        notes:
          'SDK 54, New Arch + Hermes, dev client for voice. Secrets pulled from env.',
      },
    },
  },
};
