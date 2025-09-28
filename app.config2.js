// app.config.js — SDK 54, classic arch, Hermes, Dev Client
// Reads env (via dotenv) for secrets; safe to commit without values.
import 'dotenv/config';

const {
  SUPABASE_URL = '',
  SUPABASE_ANON_KEY = '',
  OPENWEATHER_KEY = '',
  EAS_PROJECT_ID = '6c37a606-4ae0-47b1-b09b-c603b056f073', // keep yours if already set
} = process.env;

export default {
  expo: {
    name: 'ClothesForMood',
    slug: 'clothes-for-mood',
    scheme: 'clothesformood',
    version: '1.0.0',
    orientation: 'portrait',
    jsEngine: 'hermes',

    icon: './src/assets/icon.png',
    splash: {
      image: './src/assets/splash-icon.png',
      resizeMode: 'contain',
      backgroundColor: '#ffffff',
    },
    web: { favicon: './src/assets/favicon.png' },

    // Keep architecture classic for stability with voice
    plugins: [
      'expo-dev-client',
      [
        'expo-build-properties',
        {
          android: { newArchEnabled: false },
          ios: { newArchEnabled: false },
        },
      ],
    ],

    ios: {
      bundleIdentifier: 'com.anonymous.clothesformood',
      supportsTablet: true,
      infoPlist: {
        NSMicrophoneUsageDescription:
          'This app uses the microphone for voice queries.',
        NSSpeechRecognitionUsageDescription:
          'This app uses speech recognition to transcribe your voice.',
        NSCameraUsageDescription:
          'Take garment photos for your closet.',
        NSPhotoLibraryUsageDescription:
          'Pick garment photos from your library.',
        NSPhotoLibraryAddUsageDescription:
          'Save processed garment photos.',
        NSLocationWhenInUseUsageDescription:
          'Used to fetch local weather for outfit recommendations.',
      },
    },

    android: {
      package: 'com.anonymous.clothesformood',
      edgeToEdgeEnabled: true,
      adaptiveIcon: {
        foregroundImage: './src/assets/adaptive-icon.png',
        backgroundColor: '#ffffff',
      },
      // Minimal set for current features
      permissions: [
        'INTERNET',
        'RECORD_AUDIO',          // voice
        'CAMERA',                // photos
        'ACCESS_FINE_LOCATION',  // weather via GPS
      ],
    },

    extra: {
      supabaseUrl: SUPABASE_URL,
      supabaseAnonKey: SUPABASE_ANON_KEY,
      openweatherKey: OPENWEATHER_KEY,
      eas: { projectId: EAS_PROJECT_ID },
      _meta: {
        lastUpdated: new Date().toISOString().slice(0, 10),
        notes: 'SDK 54, classic arch, Hermes, Dev Client, voice-ready.',
      },
    },
  },
};

