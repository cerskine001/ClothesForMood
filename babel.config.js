// File: babel.config.js
// SDK 54 + Reanimated. Keep reanimated plugin LAST.
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [
      // If you use expo-router, uncomment the next line:
      // 'expo-router/babel',
      'react-native-worklets/plugin', // must be last  
    ],
  };
};