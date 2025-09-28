# clean-project.ps1
param(
  [switch]$StartBuild  # run "npx expo run:android --device" after reinstall
)

Set-StrictMode -Version Latest
$ErrorActionPreference = "SilentlyContinue"

function Say($msg, $color="Cyan") { Write-Host "› $msg" -ForegroundColor $color }
function RemovePath($p) {
  if (Test-Path $p) {
    Say "rm $p"
    Remove-Item -LiteralPath $p -Recurse -Force -ErrorAction SilentlyContinue
  }
}

# Move to script folder (project root)
Set-Location -LiteralPath (Split-Path -Parent $MyInvocation.MyCommand.Path)

Say "Stopping Gradle daemons..."
if (Test-Path .\android\gradlew.bat) {
  & .\android\gradlew.bat --stop | Out-Null
}

Say "Restarting ADB…"
adb kill-server | Out-Null
adb start-server | Out-Null

Say "Cleaning Android build output..."
RemovePath "android\app\build"
RemovePath "android\app\.cxx"
RemovePath "android\.gradle"
RemovePath "android\build"

Say "Cleaning RN/Expo native module builds..."
RemovePath "node_modules\react-native-screens\android\build"
RemovePath "node_modules\react-native-safe-area-context\android\build"
RemovePath "node_modules\expo-json-utils\android\build"
RemovePath "node_modules\expo-manifests\android\build"
RemovePath "node_modules\expo-eas-client\android\build"
RemovePath "node_modules\expo\android\build"

Say "Removing Metro cache..."
RemovePath ".expo"
RemovePath ".cache"
RemovePath "node_modules\.cache"

Say "Reinstalling dependencies…"
$useYarn = (Test-Path "yarn.lock") -or ((Get-Content -Raw "package.json") -match '"packageManager"\s*:\s*"yarn')
if ($useYarn) {
  Say "Detected yarn — running: yarn install --frozen-lockfile" "Yellow"
  yarn install --frozen-lockfile
} else {
  Say "Detected npm — running: npm ci" "Yellow"
  npm ci
}

if ($LASTEXITCODE -ne 0) {
  Say "Dependency install failed. Fix the errors above and re-run." "Red"
  exit 1
}

Say "Done ✅  You can now rebuild."
Say "   npx expo run:android --device" "Yellow"
Say "   (or start Metro only: npx expo start --dev-client -c)" "DarkGray"

if ($StartBuild) {
  Say "Starting Android build on a selected device…" "Green"
  npx expo run:android --device
}


