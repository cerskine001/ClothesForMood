// plugins/ksp-version-fix.plugin.js
const { withDangerousMod } = require('@expo/config-plugins');
const fs = require('fs');
const path = require('path');

function forceVersionInFile(file, pattern, replace) {
  if (!fs.existsSync(file)) return false;
  const src = fs.readFileSync(file, 'utf8');
  const next = src.replace(pattern, replace);
  if (next !== src) {
    fs.writeFileSync(file, next);
    return true;
  }
  return false;
}

module.exports = function withKspVersionFix(config, opts = {}) {
  const ksp = opts.kspVersion || '2.0.20-1';

  return withDangerousMod(config, [
    'android',
    async (cfg) => {
      const rootGradle = path.join(cfg.modRequest.projectRoot, 'android', 'build.gradle');
      const rootGradleKts = path.join(cfg.modRequest.projectRoot, 'android', 'build.gradle.kts');

      // Handle both Groovy & Kotlin scripts
      const did1 =
        forceVersionInFile(
          rootGradle,
          /id\(['"]com\.google\.devtools\.ksp['"]\)\s+version\s+['"][^'"]+['"]/g,
          `id('com.google.devtools.ksp') version '${ksp}'`
        ) ||
        forceVersionInFile(
          rootGradleKts,
          /id\("com\.google\.devtools\.ksp"\)\s+version\s+"[^"]+"/g,
          `id("com.google.devtools.ksp") version "${ksp}"`
        );

      const settings = path.join(cfg.modRequest.projectRoot, 'android', 'settings.gradle');
      const settingsKts = path.join(cfg.modRequest.projectRoot, 'android', 'settings.gradle.kts');

      // As a backstop, force via pluginManagement resolutionStrategy
      const ruleGroovy = `
pluginManagement {
  resolutionStrategy {
    eachPlugin {
      if (requested.id.id == "com.google.devtools.ksp") {
        useVersion("${ksp}")
      }
    }
  }
}
`;
      const did2 =
        fs.existsSync(settings) &&
        !fs.readFileSync(settings, 'utf8').includes('resolutionStrategy') &&
        (fs.appendFileSync(settings, '\n' + ruleGroovy), true);

      const ruleKts = `
pluginManagement {
  resolutionStrategy {
    eachPlugin {
      if (requested.id.id == "com.google.devtools.ksp") {
        useVersion("${ksp}")
      }
    }
  }
}
`;
      const did3 =
        fs.existsSync(settingsKts) &&
        !fs.readFileSync(settingsKts, 'utf8').includes('resolutionStrategy') &&
        (fs.appendFileSync(settingsKts, '\n' + ruleKts), true);

      if (did1 || did2 || did3) {
        console.log(\`🔧 Forced KSP plugin version to \${ksp}\`);
      } else {
        console.log('ℹ️ KSP version guard added (no changes needed)');
      }

      return cfg;
    },
  ]);
};
