#!/bin/bash
# Build a local, unsigned iOS Simulator archive. No GitHub or Apple account needed.
set -euo pipefail
umask 077

usage() {
  printf '%s\n' 'Usage: scripts/ios-simulator.sh [--launch [BOOTED_IOS_UDID]]' \
    'Build and verify the Tester app. Only --launch installs and opens it on a running Simulator.'
}
fail() { printf 'iOS smoke build: %s\n' "$*" >&2; exit 1; }

launch=false
case "${1:-}" in
  -h|--help) usage; exit 0 ;;
  --launch) launch=true; shift ;;
  '') ;;
  *) usage >&2; exit 2 ;;
esac
if [[ $# -gt 1 || ($# -eq 1 && "$launch" != true) ]]; then usage >&2; exit 2; fi
[[ $(uname -s) == Darwin && $(uname -m) == arm64 ]] || fail 'Use a native arm64 terminal on an Apple Silicon Mac.'
for tool in node npm python3 xcodebuild xcrun ditto; do
  command -v "$tool" >/dev/null || fail "Install $tool first."
done
node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 24 ? 0 : 1)' || fail 'Use Node.js 24 or newer.'
python3 -c 'import sys; sys.exit(sys.version_info < (3, 9))' || fail 'Use Python 3.9 or newer.'
xcode_version=$(xcodebuild -version | awk '/^Xcode / {print $2}') || fail 'Select full Xcode using xcode-select.'
[[ $xcode_version =~ ^[0-9]+(\.[0-9]+)*$ && ${xcode_version%%.*} -ge 26 ]] || fail 'Use Xcode 26 or newer with iOS Simulator support.'
xcrun --sdk iphonesimulator --show-sdk-version >/dev/null || fail 'Install the iOS Simulator SDK in Xcode.'

if [[ $launch == true ]]; then
  device=$(xcrun simctl list devices booted --json | python3 -c '
import json, sys
requested = sys.argv[1].upper()
ids = [d["udid"] for runtime, devices in json.load(sys.stdin)["devices"].items()
       if runtime.startswith("com.apple.CoreSimulator.SimRuntime.iOS-")
       for d in devices if d.get("state") == "Booted" and d.get("isAvailable", True)
       and (not requested or d["udid"].upper() == requested)]
if len(ids) != 1:
    sys.exit("Start one iOS Simulator or pass --launch followed by its booted UDID.")
print(ids[0])
' "${1:-}")
fi

root=$(cd "$(dirname "$0")/.." && pwd -P)
scratch=$(cd "${TMPDIR:-/tmp}" && pwd -P)
work=$(mktemp -d "$scratch/copticgpt-ios.XXXXXXXX")
trap 'rm -rf -- "$work"' EXIT
cd "$root"
printf 'Preparing a clean Tester build with Xcode %s…\n' "$xcode_version"
# Stage only build inputs. Never reuse generated public/, local config, dependencies
# or signing assets. Keep the developer's working copy untouched.
python3 - "$work" <<'PY'
from pathlib import Path
from shutil import copyfile
import sys

target = Path(sys.argv[1])
patterns = [
    'package.json', 'package-lock.json', 'tsconfig.json', 'vite.config.ts', 'capacitor.config.ts',
    'scripts/mobile.mjs', 'scripts/precache.mjs', 'scripts/worker.js', 'scripts/native-assets.mjs',
    'scripts/verify-mobile.py', 'tests/mobile.test.ts', 'tests/voice.test.ts', 'tests/LiteModelStoreTests.swift',
    'tests/LibraryTransferTests.swift',
    'web/index.html', 'web/src/*.ts', 'web/src/*.tsx', 'web/src/*.js', 'web/src/*.css',
    'web/src/companionSkills.json', 'web/src/semanticAssets.json', 'web/src/voiceAssets.json',
    'web/public/*.png', 'web/public/*.webp', 'web/public/*.webmanifest', 'web/public/bible/*.json.gz',
    'web/public/fonts/NotoSansCoptic-Regular.ttf', 'web/public/fonts/OFL.txt',
    'ios/debug.xcconfig', 'ios/App/App.xcodeproj/project.pbxproj', 'ios/App/App/*.swift',
    'ios/App/App/Info.plist', 'ios/App/App/Base.lproj/*.storyboard',
    'ios/App/App/Assets.xcassets/**/Contents.json', 'ios/App/App/Assets.xcassets/**/*.png',
    'ios/App/CapApp-SPM/Package.swift', 'ios/App/CapApp-SPM/Sources/**/*.swift',
]
for pattern in patterns:
    for path in Path('.').glob(pattern):
        if path.name.startswith('.') or any(p.is_symlink() for p in (path, *path.parents)):
            sys.exit(f'Unexpected build input: {path}')
        (target / path.parent).mkdir(parents=True, exist_ok=True)
        copyfile(path, target / path)
PY
cd "$work"
xcrun swiftc -parse-as-library ios/App/App/LiteModelStore.swift tests/LiteModelStoreTests.swift \
    -o "$work/LiteModelStoreTests"
"$work/LiteModelStoreTests"
xcrun swiftc -swift-version 6 -parse-as-library ios/App/App/LibraryTransfer.swift tests/LibraryTransferTests.swift \
    -o "$work/LibraryTransferTests"
"$work/LibraryTransferTests"
npm ci --include=dev --no-audit --no-fund
node --test tests/mobile.test.ts tests/voice.test.ts
npm run build:mobile -- --tester
./node_modules/.bin/cap sync ios

# The generated local CapApp-SPM package references npm-locked plugins. Lock
# both remote packages in the temporary project's workspace before resolution.
project=ios/App/App.xcodeproj
pins="$project/project.xcworkspace/xcshareddata/swiftpm"
mkdir -p "$pins"
cat > "$pins/Package.resolved" <<'JSON'
{
  "version": 2,
  "pins": [
    {
      "identity": "capacitor-swift-pm",
      "kind": "remoteSourceControl",
      "location": "https://github.com/ionic-team/capacitor-swift-pm.git",
      "state": {"revision": "569aa206ea1f05715ee02dadd70301c969b3fe38", "version": "8.7.2"}
    },
    {
      "identity": "litert-lm",
      "kind": "remoteSourceControl",
      "location": "https://github.com/google-ai-edge/LiteRT-LM.git",
      "state": {"revision": "a38b9962f8f24a65b23d2d870770e43d7da2c8f6"}
    }
  ]
}
JSON
xcodebuild -project "$project" -scheme App -configuration Debug \
  -destination 'generic/platform=iOS Simulator' -derivedDataPath "$work/DerivedData" \
  -disableAutomaticPackageResolution ARCHS=arm64 CODE_SIGNING_ALLOWED=NO build

app="$work/DerivedData/Build/Products/Debug-iphonesimulator/App.app"
bundle_id=$(python3 - "$app/Info.plist" <<'PY'
import plistlib, sys
with open(sys.argv[1], 'rb') as f:
    info = plistlib.load(f)
if info.get('DTPlatformName') != 'iphonesimulator' or info.get('CFBundleIdentifier') != 'com.hadysalama.copticgpt':
    sys.exit('Unexpected app identifier or destination platform.')
print(info['CFBundleIdentifier'])
PY
)
xcrun lipo "$app/App" -verify_arch arm64
xcrun lipo "$app/Frameworks/CLiteRTLM.framework/CLiteRTLM" -verify_arch arm64
ditto -c -k --keepParent "$app" "$work/ios-simulator.zip"
python3 scripts/verify-mobile.py "$work/ios-simulator.zip"
out="$root/ios/App/output"
mkdir -p "$out"
release=$(mktemp -d "$out/Tester.XXXXXXXX")
mv "$work/ios-simulator.zip" "$release/"
printf 'Verified unsigned iOS Simulator archive: %s/ios-simulator.zip\n' "$release"
if [[ $launch == true ]]; then
  xcrun simctl install "$device" "$app"
  xcrun simctl launch --terminate-running-process "$device" "$bundle_id"
fi
