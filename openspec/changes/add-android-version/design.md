# Design

## Context

See [proposal.md](proposal.md) for the motivation and the [Android spec](specs/android-game-client/spec.md) for the behavior contract. The Phaser/Vite frontend already has touch taps, pinch handling, DOM text inputs and room reconnection. It has no Android packaging, and parts of its targeting UI rely on mouse hover or keyboard instructions. Render deploys the browser frontend separately from the Colyseus backend.

## Goals / Non-Goals

**Goals:** Package the same client and assets, adapt only platform-specific presentation and input, and keep Android and browser releases compatible with the same backend.

**Non-Goals:** A separate player identity, protocol, offline simulation, or native rewrite of Phaser screens.

## Decisions

1. **Use a Capacitor Android shell with local assets.** Add a root Capacitor configuration and commit the Android Gradle project and wrapper under `android/`. Build `frontend/dist` with the existing frontend workspace build and use it as Capacitor's `webDir`; sync it before assembling an APK or AAB. Verify the absolute `/assets/` paths used by `GameScene` work at the app's local origin. Do not point the release shell at a hosted Vite app. Capacitor keeps one frontend and a small native integration layer; a PWA alone would not meet the Play distribution goal, a Trusted Web Activity would depend on a hosted frontend, and a native rewrite would duplicate the game UI.

2. **Use a landscape Android presentation.** Declare the Android activity as a game and request landscape. Set the initial minimum SDK to API 29 (Android 10) to bound the tested range; document the current WebView requirement. Use a Capacitor/Gradle toolchain that supports the current Play target SDK (API 36 as of November 2026; recheck before release). Keep Phaser's resizable canvas, but derive Android layout and hit regions from the usable content area after system-bar and cutout insets. Keep DOM name inputs aligned to the canvas layout as the on-screen keyboard changes the viewport. Prefer scrollable menus and a compact HUD layout to shrinking hit areas below 48 dp. Recompute layout on viewport changes and verify both device orientations permitted by the landscape configuration; do not rely on an orientation opt-out or on hiding system UI.

3. **Reuse gameplay actions and add touch-specific aiming.** Extend the existing touch tap/pinch arbitration rather than introducing a separate movement controller. Dispatch HUD and arena actions only from completed, eligible touches, with the HUD and minimap kept outside world hit testing. Unit targeting uses the existing visible-target checks. Mortar and Barricade taps stage a world-space point; render the corresponding preview, then revalidate against current state on explicit confirmation and let the server make the final decision. Keep Confirm and Cancel out of the arena hit path. Use mode and validity feedback visible without hover; leave mouse-based click-to-cast, cursor feedback and shortcuts unchanged. Handle Back in order: dismiss the keyboard, cancel targeting, ask before leaving an active match, then use the existing menu navigation or Android's normal system behavior.

4. **Share endpoint configuration and the existing reconnection path.** Resolve `VITE_BACKEND_HTTP_URL` and `VITE_BACKEND_WS_URL` consistently for lobby HTTP, the deployment badge and Colyseus. An Android release build must fail before packaging if explicit HTTPS/WSS URLs for its intended environment are missing or invalid; never derive them from the packaged WebView origin. Leave the browser's local development defaults unchanged. Keep cleartext disabled for release; use secure device-accessible endpoints for testing. Verify the WebView origin can use the existing HTTP and WebSocket services without relaxing release transport settings. Use Android lifecycle callbacks to clear unfinished gestures and local aim state on backgrounding, and resume the existing reconnect flow on foreground if the socket dropped. Keep reconnection single-flight and bounded by the existing server reservation, with no reset of the attempt budget on repeated foreground events and no automatic new join after expiry. Rebind to the server's current snapshot rather than storing room credentials across app process death. This avoids Android-specific room rules, server pauses, duplicate participants and stale commands.

5. **Use Play App Signing with an owner-controlled release gate.** Produce a debug APK for local testing and an upload-signed AAB for Play; keep the upload keystore and credentials out of Git and build outputs. Confirm the application ID before the first upload and increment `versionCode` per uploaded build. Use a test bundle pointed at the existing test backend, then a separately versioned production candidate pointed at the approved live backend. Validate and smoke-test the production candidate on a Play test track before promoting that same bundle; do not promote the staging build. Use internal testing first, then closed testing and production-access approval if the publisher account requires them. The authorized publisher controls final submission and rollout; a Play listing or approved production account is not assumed to exist.

## Risks / Trade-offs

Implementation uses a scrollable, unscaled Phaser menu canvas on Android and an
HTML ability bar below the arena. Both call the existing scene actions. This
keeps 48 dp controls usable on short phone viewports without changing desktop
layout or duplicating gameplay logic.

The Android build targets Chrome 74 and uses Phaser's Canvas renderer. The
Android-10 emulator's original WebView hangs during WebGL startup, while Canvas
loads the offline menu correctly. Browser renderer selection remains unchanged.
Physical-device performance remains a release check.

- **Short phone viewports or keyboard overlap** -> Check the smallest supported landscape test layout with a cutout and both system navigation modes. Use scroll or reflow rather than overlapping hit zones.
- **Android suspends callbacks or kills the process** -> Test short and expired reconnects on device; a killed app returns to the main menu with its saved name rather than promising background play or a restored room.
- **Installed versions lag behind the web deployment** -> Cross-test with the browser and release backend before promotion; avoid incompatible backend deploys while an installed version is supported.
- **Play rules or assets block release** -> Recheck target SDK and other applicable requirements in Play Console; review redistribution rights for shipped assets and complete data disclosures from actual app and server behavior, including display names, networking and any retained logs. Do not add analytics, ads or unrelated Android permissions in this change.

## Migration Plan

1. Keep the existing browser deployment independent. Build a debug APK and complete a mixed Android/browser match against the test environment.
2. Set up Play App Signing, prepare the store listing and privacy materials, and exercise installation and upgrades on a Play test track. For personal developer accounts created after 13 November 2023, budget for at least 12 testers opted in continuously for 14 days and subsequent production-access approval, if applicable to the publisher account.
3. With the publisher's authorization, submit and release the tested production bundle after approval. Verify the listing, installation and live matchmaking. If a release causes problems, halt any rollout in progress and prepare a fixed or reverted build with a higher version code; do not rely on downgrading already-installed clients.

References: [Capacitor Android](https://capacitorjs.com/docs/android), [Android orientation and resizability](https://developer.android.com/develop/adaptive-apps/guides/app-orientation-aspect-ratio-resizability), [Android touch target sizing](https://developer.android.com/guide/topics/ui/accessibility/apps), [Play target SDK](https://developer.android.com/google/play/requirements/target-sdk), [Play App Signing](https://support.google.com/googleplay/android-developer/answer/9842756), [Play testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465), and [Play Data safety](https://support.google.com/googleplay/android-developer/answer/10787469).
