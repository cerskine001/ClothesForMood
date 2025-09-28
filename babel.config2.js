// babel.config.js — minimal for SDK 54
module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    // If you later add Reanimated, add its plugin LAST here.
  };
};
