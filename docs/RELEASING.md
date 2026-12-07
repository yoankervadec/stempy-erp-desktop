# Releasing

## macOS

The app is signed with a Developer ID certificate, then notarized: Apple scans it
and issues a ticket, which electron-builder staples to the app so Gatekeeper opens
it without a warning, even offline. One universal build serves Apple silicon and
Intel Macs: `dist/stempy-erp-<version>-mac.dmg` to download, `-mac.zip` for
auto-update.

### One-time setup

1. **Developer ID Application certificate.** In Xcode: Settings > Accounts, add the
   Apple ID, select the team, Manage Certificates, `+`, *Developer ID Application*.
   (Only the account holder can create one.) It lands in the login keychain with its
   private key. Check:

   ```bash
   security find-identity -v -p codesigning
   # 1) ... "Developer ID Application: <Name> (<TEAMID>)"
   ```

   Back it up now: Keychain Access > login > My Certificates, right-click the
   certificate > Export, as a `.p12` with a password, kept in a password manager.
   Losing the private key means creating a new certificate; it does not break apps
   already shipped.

2. **Notarization credentials**, stored in the keychain under the profile name
   `stempy-notary` (the name `npm run release:mac` uses). Create an API key in App
   Store Connect: Users and Access > Integrations > App Store Connect API > Team
   Keys, `+`, access *Developer*. Note the Key ID and the Issuer ID, download the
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
