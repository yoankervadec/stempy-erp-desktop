#!/bin/sh
# Builds, signs and notarizes the macOS app, then uploads it to a draft GitHub
# release named after package.json's version. Nobody gets it until the draft is
# published on github.com. See docs/RELEASING.md.
set -eu
cd "$(dirname "$0")/.."

fail() {
  echo "release-mac: $1" >&2
  exit 1
}

# Everything checked first: the build takes several minutes.
[ -z "$(git status --porcelain)" ] || fail "commit or stash your changes first: a release is built from what is committed."
security find-identity -v -p codesigning | grep -q "Developer ID Application" \
  || fail "no Developer ID Application certificate in the keychain."
xcrun notarytool history --keychain-profile stempy-notary >/dev/null 2>&1 \
  || fail "no notarization credentials under the keychain profile stempy-notary."
GH_TOKEN=$(security find-generic-password -s stempy-github-releases -w 2>/dev/null) \
  || fail "no GitHub token in the keychain (service stempy-github-releases)."
export GH_TOKEN
export APPLE_KEYCHAIN_PROFILE=stempy-notary

echo "release-mac: version $(node -p "require('./package.json').version")"
# A packaged app asks for its server; .env's development server stays out of it.
MAIN_VITE_SERVER_URL= npm run build
npx electron-builder --mac --publish always -c.forceCodeSigning=true
