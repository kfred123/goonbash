# Tasks

## 1. Android shell and build

- [x] 1.1 Set up the Capacitor Android project, Gradle wrapper, app identity, landscape game activity and local `frontend/dist` packaging. Verify a fresh debug APK installs on Android 10 and loads the main menu without network or a hosted frontend.
- [x] 1.2 Share backend endpoint resolution across lobby requests, the deployment badge and Colyseus. Add tests for unchanged browser defaults and valid Android endpoints; verify Android release packaging rejects missing, malformed, loopback and cleartext endpoints.
- [x] 1.3 Document toolchain, environment configuration and build/sync/install commands in the repository. Verify the debug build instructions work from a clean checkout with no signing credentials.

## 2. Landscape menus and touch controls

- [x] 2.1 Adapt the game container, menus and HUD to landscape insets and keyboard resizing. On a compact phone or emulator, measure essential control hit areas at or above 48 by 48 dp with no overlap, and verify both name fields remain usable with the software keyboard open.
- [x] 2.2 Route touch UI, world taps and pinches through the existing input handling without changing desktop controls. Test valid movement/attack taps and zoomed coordinates, plus cancelled, outside, multi-touch and HUD/minimap inputs that must not send arena commands.
- [x] 2.3 Add Android targeting affordances: visible mode feedback, unit selection, ground previews with separate confirmation, cancel and Back navigation. Test invalid and concealed targets, cancellation with no cast or movement, revalidation before confirmation, and exactly one request at a confirmed world point; run the existing mouse and keyboard targeting tests.

## 3. Lifecycle and multiplayer integration

- [x] 3.1 Wire Android background/foreground transitions to clear local touch and aim state and reuse the existing bounded reconnect path. Test repeated foreground notifications, success with the same participant, and expiry that reports failure without joining another room.
- [x] 3.2 Run a touch-only match between the packaged Android app and the browser on the same test backend, from name entry and lobby setup through results and return to menu. Verify app assets, visibility, role/readiness controls, and the persisted name.
- [ ] 3.3 On a physical device, verify short and expired disconnections after app switching or network loss, plus a clean relaunch after process death. Repeat the main layout and input smoke checks on a current Android device with a cutout and both gesture and three-button navigation.

## 4. Google Play distribution

- [ ] 4.1 Document versioning, signing, environment selection and rollback. Have the publisher confirm the application ID and configure Play App Signing. Verify upload-signed AABs meet the current Play target SDK rules and that the documented signing process leaves keys and credentials outside the repository and build outputs.
- [ ] 4.2 Prepare the store icon, graphics, screenshots, listing, content rating, public privacy policy, in-app policy link and Data safety declarations. Verify shipped asset rights and match the disclosures to the actual Android app and backend data handling before any track that requires them.
- [ ] 4.3 With publisher access, upload the test bundle to Play internal testing and verify a Play-installed build connects to the test backend. Complete closed testing and secure production access if the account requires it; verify eligibility in Play Console.
- [ ] 4.4 Build a higher-version production candidate against the approved live backend and verify clean installation, upgrade and a mixed-platform match from a Play testing track. With publisher authorization, submit that same bundle for review and publish after approval; verify the production listing, installation and live matchmaking in an enabled region.
