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
   `stempy-notary` (the name `npm run release:mac` uses). Create an API key in App
   Store Connect: Users and Access > Integrations > App Store Connect API > Team
   Keys, `+`, access _Developer_. Note the Key ID and the Issuer ID, download the
   `.p8` (it can be downloaded only once), then:

   ```bash
   xcrun notarytool store-credentials stempy-notary \
     --key ~/Downloads/AuthKey_<KEYID>.p8 --key-id <KEYID> --issuer <ISSUER-ID>
   ```

   Then move the `.p8` into the password manager; CI will need it later.

### Each release

1. Set the server address in `.env` (`MAIN_VITE_SERVER_URL`): it is still built into
   the app until the app asks for it at first launch.
2. Bump the version: `npm version patch` (or `minor`), which commits and tags.
3. `npm run release:mac`. It fails if the certificate is missing (`forceCodeSigning`)
   and notarizes with the `stempy-notary` profile; notarization takes a few minutes.
4. Verify:

   ```bash
   spctl -a -vvv -t exec "dist/mac-universal/Stempy ERP.app"
   # accepted, source=Notarized Developer ID
   xcrun stapler validate "dist/mac-universal/Stempy ERP.app"
   ```

   Then download the `.dmg` through a browser on another Mac (or another user
   account) and open it: that is the path a customer takes.

`npm run build:mac` makes a local test build: signed with the certificate when it
is there, ad hoc otherwise, and never notarized.

### Local Network

`build/unique-uuid.cjs` gives the executable its own Mach-O UUID so macOS Local
Network privacy tells this app apart from other Electron apps (only matters for a
server on the LAN). Check it after an Electron upgrade:

```bash
dwarfdump --uuid "dist/mac-universal/Stempy ERP.app/Contents/MacOS/Stempy ERP"
# two UUIDs (x86_64, arm64), neither equal to the stock Electron binary's
```
