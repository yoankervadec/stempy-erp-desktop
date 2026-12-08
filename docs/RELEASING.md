# Releasing

## macOS

The app is signed with a Developer ID certificate, then notarized: Apple scans it
and issues a ticket, which electron-builder staples to the app so Gatekeeper opens
it without a warning, even offline. One universal build serves Apple silicon and
Intel Macs: `dist/stempy-erp-<version>-mac.dmg` to download, `-mac.zip` for
auto-update.

### One-time setup

1. **Developer ID Application certificate**, made on the Mac that builds (the private
   key is created there). Only the account holder can create one.
   - Keychain Access > Certificate Assistant > Request a Certificate From a
     Certificate Authority: email, name, _Saved to disk_. This puts the private key
     in the login keychain.
   - developer.apple.com/account > Certificates > `+` > _Developer ID Application_,
     profile type _G2 Sub-CA_, upload the request, download the `.cer`.
   - Import it into the login keychain from the command line (double-clicking it
     while Keychain Access shows _System Roots_ fails: that keychain is read-only),
     with Apple's intermediate certificate, which Xcode would otherwise install:

     ```bash
     security import ~/Downloads/developerID_application.cer -k ~/Library/Keychains/login.keychain-db
     curl -fsSLO https://www.apple.com/certificateauthority/DeveloperIDG2CA.cer
     security import DeveloperIDG2CA.cer -k ~/Library/Keychains/login.keychain-db
     security find-identity -v -p codesigning
     # 1) ... "Developer ID Application: <Name> (<TEAMID>)"   1 valid identities found
     ```

   - Let `codesign` use the key: sign any file once from Terminal and answer the
     prompt with the login password and _Always Allow_. Without it, signing from a
     non-interactive shell fails with `errSecInternalComponent`.

     ```bash
     cp /usr/bin/true /tmp/sign-test
     codesign --sign "Developer ID Application: <Name> (<TEAMID>)" --force /tmp/sign-test
     ```

   Back it up now: Keychain Access > login > My Certificates, right-click the
   certificate > Export, as a `.p12` with a password, kept in a password manager.
   Losing the private key means creating a new certificate; it does not break apps
   already shipped.

2. **Notarization credentials**, stored in the keychain under the profile name
   `stempy-notary` (the name `scripts/release-mac.sh` uses). Create an API key in App
   Store Connect: Users and Access > Integrations > App Store Connect API > Team
   Keys, `+`, access _Developer_. Note the Key ID and the Issuer ID, download the
   `.p8` (it can be downloaded only once), then:

   ```bash
   xcrun notarytool store-credentials stempy-notary \
     --key ~/Downloads/AuthKey_<KEYID>.p8 --key-id <KEYID> --issuer <ISSUER-ID>
   ```

   Then move the `.p8` into the password manager; CI will need it later.

3. **GitHub token**, to upload releases, stored in the keychain under the service
   name `stempy-github-releases`. On github.com: Settings > Developer settings >
   Personal access tokens > Fine-grained tokens > _Generate new token_; repository
   access _Only select repositories_: `stempy-erp-desktop`; repository permission
   _Contents: Read and write_. Copy it, then (it asks for the token, twice):

   ```bash
   security add-generic-password -s stempy-github-releases -a "$USER" -w
   ```

   A token expires: when uploads start failing with 401, make a new one and store it
   again with `-U` added (update).

### Each release

Releases are GitHub Releases of `yoankervadec/stempy-erp-desktop` (public). The
app checks them 10 seconds after it starts and every 4 hours, downloads a newer
published version in the background, shows _Restart to update_ in its title bar,
and installs it on restart or on the next quit (`src/main/updater.ts`). A draft is
never seen by the app.

1. Bump the version: `npm version patch` (or `minor`), which commits and tags.
2. `npm run release:mac` (`scripts/release-mac.sh`). It checks the certificate, the
   notarization profile, the GitHub token and a clean working tree before anything,
   then builds, signs, notarizes (a few minutes; the first submissions of a new
   developer account can take an hour or more) and uploads the `.dmg`, the `.zip`,
   their block maps and `latest-mac.yml` to a **draft** release `v<version>`.
3. Verify the app it built:

   ```bash
   spctl -a -vvv -t exec "dist/mac-universal/Stempy ERP.app"
   # accepted, source=Notarized Developer ID
   xcrun stapler validate "dist/mac-universal/Stempy ERP.app"
   ```

4. Push the commit and its tag (`git push && git push --tags`), so the release's tag
   is that commit (otherwise GitHub makes the tag from `main` when you publish).
5. On github.com > Releases, open the draft, write what changed, _Publish release_.
   Installed apps pick it up within 4 hours, or at their next start.

The download link for new users is the release's `.dmg`; the latest one is always
on `https://github.com/yoankervadec/stempy-erp-desktop/releases/latest`.

Before the first release to someone else, try the whole path once: install version
N from its `.dmg` downloaded through a browser, publish N+1, open N, and wait for
_Restart to update_.

`npm run build:mac` makes a local test build: signed with the certificate when it
is there, ad hoc otherwise, never notarized, never uploaded. Updates are off when
the app is not packaged (`npm run dev`, e2e).

### Fuses

`electronFuses` in `electron-builder.yml` locks the packaged app: it cannot be run
as Node (`ELECTRON_RUN_AS_NODE`, `NODE_OPTIONS`, `--inspect`), and it loads only its
own `app.asar`, checked against the hash in the signed `Info.plist`. Playwright
needs `--inspect`, so e2e runs against the unpackaged app only. Check the fuses
of a build:

```bash
npx @electron/fuses read --app "dist/mac-universal/Stempy ERP.app"
# RunAsNode is Disabled ... EnableEmbeddedAsarIntegrityValidation is Enabled
```

### Local Network

`build/unique-uuid.cjs` gives the executable its own Mach-O UUID so macOS Local
Network privacy tells this app apart from other Electron apps (only matters for a
server on the LAN). Check it after an Electron upgrade:

```bash
dwarfdump --uuid "dist/mac-universal/Stempy ERP.app/Contents/MacOS/Stempy ERP"
# two UUIDs (x86_64, arm64), neither equal to the stock Electron binary's
```
