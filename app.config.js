// app.config.js
import 'dotenv/config';
import kspVersionFix from "./plugins/ksp-version-fix.plugin.js";


const { SUPABASE_URL, SUPABASE_ANON_KEY, OPENWEATHER_KEY } = process.env;

export default {
  expo: {
    name: 'ClothesForMood',
    slug: 'clothes-for-mood',
    scheme: 'clothesformood',
    version: '1.0.0',
    orientation: 'portrait',
    icon: './src/assets/icon.png',
    userInterfaceStyle: 'light',
    newArchEnabled: false,          // classic arch (recommended for @react-native-voice today)
    jsEngine: 'hermes',

    plugins: [
      [
        "expo-build-properties",
        {
          android: {
            kotlinVersion: "2.1.20",         // or 2.0.21 if you prefer
            newArchEnabled: false,
            gradleProperties: {
              "kotlinVersion": "2.1.20",
              "android.kotlinVersion": "2.1.20",
              "kspVersion": "2.1.20-2.0.1"   // pair that matches Kotlin above
            }
          }
        }
      ], 
      'expo-dev-client',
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
       // safe fallbacks for local dev ONLY (don't put secrets here if you publish the repo)
      supabaseUrl: process.env.EXPO_PUBLIC_SUPABASE_URL,
      supabaseAnonKey: process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY,
      openweatherKey: process.env.EXPO_PUBLIC_OPENWEATHER_KEY,
      eas: { projectId: '6c37a606-4ae0-47b1-b09b-c603b056f073' },
      _meta: {
        lastUpdated: '2025-09-16',
        notes: 'SDK 54, Classic Arch + Hermes, dev client for voice. Secrets pulled from env.',
      },
    },
  },
};
