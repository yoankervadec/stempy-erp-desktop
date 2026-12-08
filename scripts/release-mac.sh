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

VERSION=$(node -p "require('./package.json').version")
echo "release-mac: version $VERSION"
# A packaged app asks for its server; .env's development server stays out of it.
MAIN_VITE_SERVER_URL= npm run build

# The draft is made here, before electron-builder: its dmg and zip uploads run at
# the same time, and when no release exists yet each one creates its own, which
# leaves a second draft holding only the dmg's block map.
REPO=https://api.github.com/repos/yoankervadec/stempy-erp-desktop
curl -fsS -H "Authorization: Bearer $GH_TOKEN" "$REPO/releases?per_page=100" \
  | TAG="v$VERSION" node -e '
      const releases = JSON.parse(require("fs").readFileSync(0, "utf8"))
      process.exit(releases.some((r) => r.tag_name === process.env.TAG) ? 0 : 1)' \
  || curl -fsS -o /dev/null -H "Authorization: Bearer $GH_TOKEN" -X POST "$REPO/releases" \
    -d "{\"tag_name\":\"v$VERSION\",\"name\":\"$VERSION\",\"draft\":true}" \
  || fail "could not create the draft release v$VERSION."
npx electron-builder --mac --publish always -c.forceCodeSigning=true
