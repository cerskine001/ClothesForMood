<#  rebuild.ps1  —  Clean rebuild for Expo SDK 54 / RN 0.76 on Windows
    - No rimraf needed (PowerShell only)
    - Kills Gradle daemons
    - Nukes build artifacts and (optionally) user Gradle caches
    - Regenerates android/ with prebuild
    - Removes 'enableBundleCompression' if Expo re-inserts it
    - Builds & installs to the selected Android device
#>

Set-StrictMode -Version Latest
$ErrorActionPreference = "Stop"

function Write-Step($msg) { Write-Host "`n=== $msg ===" -ForegroundColor Cyan }

# 0) Stop any running Gradle daemons (ignore errors)
Write-Step "Stopping Gradle daemons"
if (Test-Path ".\android\gradlew.bat") { pushd android; ./gradlew.bat --stop 2>$null; popd } else { & cmd /c "gradlew --stop" 2>$null }

# 1) Remove project build outputs (safe)
Write-Step "Removing project build outputs"
Remove-Item -Recurse -Force .\android     -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force .\ios         -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force .\.expo       -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force .\.gradle     -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force .\node_modules -ErrorAction SilentlyContinue
Remove-Item              .\package-lock.json -ErrorAction SilentlyContinue

# 2) (Optional) Nuke *user* Gradle cache if you keep seeing "Could not read workspace metadata" or Kotlin plugin resolution errors
# Comment out these three lines if you don't want the global cache cleared.
Write-Step "OPTIONAL: Clearing user Gradle cache (transforms + modules-2)"
$gradleUser = Join-Path $env:USERPROFILE ".gradle\caches"
Remove-Item -Recurse -Force (Join-Path $gradleUser "transforms") -ErrorAction SilentlyContinue
Remove-Item -Recurse -Force (Join-Path $gradleUser "modules-2")  -ErrorAction SilentlyContinue

# 3) Fresh install
Write-Step "Installing npm deps"
npm install

# 4) Regenerate android/ with the config in app.config.js / app.json
Write-Step "expo prebuild --clean"
npx expo prebuild --clean

# 5) Guard: strip any react.enableBundleCompression lines if Expo re-added them
Write-Step "Removing 'enableBundleCompression' from android/app/build.gradle (if present)"
$gradlePath = "android/app/build.gradle"
if (Test-Path $gradlePath) {
  $content = Get-Content $gradlePath -Raw
  $new = $content -replace '^\s*enableBundleCompression\s*=\s*.*$','' -replace '^\s*//\s*enableBundleCompression\s*=\s*.*$',''
  if ($new -ne $content) {
    $new | Set-Content -NoNewline $gradlePath
    Write-Host "  → Removed."
  } else {
    Write-Host "  → Not found (good)."
  }
} else {
  Write-Host "  → build.gradle not found yet; skipping."
}

# 6) Build & install
Write-Step "Building & installing to your Android device (expo run:android -d)"
npx expo run:android -d

