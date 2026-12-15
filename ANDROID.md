# Android development

The Android shell packages the existing Phaser client; it does not load the
hosted frontend. Browser and Android players use the same backend for the
selected environment. Gameplay and touch UI work are tracked in
`openspec/changes/add-android-version/tasks.md`; local development does not
complete the Google Play release.

## Prerequisites

- Node.js 22 or newer and npm.
- Java 21 and Android SDK platform 36 with its build tools.
- `ANDROID_HOME` pointing to the SDK (or an untracked `android/local.properties`
  with `sdk.dir` set by Android Studio).
- An Android 10 or newer emulator or phone with a current system WebView.

The Gradle wrapper supplies the project's Gradle version; do not substitute a
globally installed Gradle. SDK licenses must already be accepted through Android
Studio. Only Android is configured.

## Build and install (PowerShell)

Run from the repository root:

```powershell
npm ci
$env:VITE_BACKEND_HTTP_URL = 'https://goonbash-backend-test.onrender.com'
$env:VITE_BACKEND_WS_URL = 'wss://goonbash-backend-test.onrender.com'
npm run android:apk
adb install -r .\android\app\build\outputs\apk\debug\app-debug.apk
```

`android:apk` builds the shared package and frontend, validates the endpoint
configuration, synchronizes local assets/plugins and calls `assembleDebug`.
No signing credentials are needed for a debug build. The example uses the
repository's existing Render test backend, not a production deployment.

Both Android endpoints are required. Android packaging rejects missing or
malformed URLs, HTTP/WS cleartext, loopback hosts and credentials in URLs. Use a
device-accessible HTTPS/WSS backend for local testing as well; `localhost` in
the app is its packaged WebView origin, not your development server.
Vite variables are public build configuration, never secrets.
The Android JavaScript build targets Chrome 74 to run on the original Android-10
emulator WebView as well; keep WebView updated on real devices.
Android uses Phaser's Canvas renderer because the original Android-10 emulator
WebView hangs during WebGL startup. The browser keeps its existing automatic
renderer selection; check Canvas performance on physical devices before release.

To open the generated project in Android Studio:

```powershell
npm run android:sync
npm run android:open
```

Resync after changing frontend code or native plugins. Do not run a Gradle
assembly against stale or browser-only assets. The normal browser commands
(`npm run dev --workspace=frontend` and `npm run build --workspace=frontend`)
keep their existing local endpoint defaults.

## Beta APK (CI)

`.github/workflows/android-beta-apk.yml` runs on the same triggers as the
Render test deployment (every pull request push and every push to `main`).
It builds an unsigned release APK against the Render test backend
(`GOONBASH_UNSIGNED_RELEASE=true`), signs it in a separate job with the
`ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`
and `ANDROID_KEY_PASSWORD` secrets, and replaces the `goonbash-beta.apk` asset
of the `beta` prerelease on GitHub. The version code is the workflow run
number, so newer betas install over older ones. Like the shared test server,
the beta always reflects the most recently pushed commit. This beta key is not
the Play upload key.

## Touch presentation

Android menus scroll in the usable landscape area rather than reducing controls
below 48 dp. Pan horizontally or vertically to reach longer forms and lists.
Opening the software keyboard does not discard the name field. In a match, the
ability bar has separate activation and purchase buttons. Mortar and Barricade
stage a ground point before Confirm; Cancel or Android Back discards the aim.
Back outside targeting asks before leaving an active match.

App backgrounding clears unfinished touches and aim. The server match continues;
the existing room can reconnect only while its server reservation remains valid.
A killed process opens the main menu again, with the saved name.

With the frontend dev server running with the secure endpoint variables above,
`/tests/android.html` exercises the Android HUD, ground confirmation, cancellation,
input suppression and lifecycle cleanup without a backend room. The existing
`/tests/mortar.html` and `/tests/cameraZoom.html` exercise the browser controls.

## Release gate

The provisional application ID is `com.goonbash.game`. The publisher must
confirm it before the first Play upload; changing it afterwards creates a
different Play application. Target SDK is currently 36; recheck Google's
requirements before release. Increase `versionCode` for every uploaded bundle.

A Play release requires an upload keystore kept outside the repository,
Play App Signing, a reviewed privacy policy and Data safety declarations,
licensed app/store assets, and successful installation and multiplayer checks
from a Play testing track. Signing setup and Play publication remain tracked
release tasks; `android:bundle` must not be treated as proof of a Play-ready
release.

For an upload-signed bundle, set the following public configuration and supply
`GOONBASH_UPLOAD_STORE_PASSWORD` and `GOONBASH_UPLOAD_KEY_PASSWORD` through your
trusted secrets manager or CI secrets. Do not put passwords in shell history,
source files or committed environment files.

```powershell
$env:GOONBASH_UPLOAD_KEYSTORE = 'C:\private\goonbash-upload.jks'
$env:GOONBASH_UPLOAD_KEY_ALIAS = 'upload'
$env:GOONBASH_VERSION_CODE = '1'
$env:GOONBASH_VERSION_NAME = '1.0.0'
npm run android:bundle
```

Keep both backend variables set for the intended environment as shown above.
Release tasks reject missing signing/version configuration, invalid version
codes and keystores inside the repository (including ignored build directories).
The upload-signed AAB is written to
`android/app/build/outputs/bundle/release/app-release.aab`. Never substitute the
debug key for the publisher's upload key. Keep that key backed up outside the
repository and register it with the publisher's Play App Signing setup.

Use a separately versioned candidate for the approved production backend.
Test that exact bundle on a Play testing track before promoting it, rather
than promoting a build pointing at the test server. The authorized publisher
controls submission and rollout. If needed, halt a rollout and ship a fixed
or reverted build with a higher version code; installed clients cannot be
rolled back by lowering that code.
