# Google Play release preparation

Checked against official guidance on December 20, 2026. The code now supports local song/lyrics importing. This document does not certify approval or a successful native build.

The Android ML Kit test APK was built and its signing and contents verified on December 22, 2026. See [the APK and device test instructions](ANDROID-TEST.md). This is a test-signed build; production release work below is still pending.

## Configuration prepared

- `eas.json`: an internal APK profile and production Android App Bundle profile, with remote version increments.
- `app.json`: Android compile/target API 36, version code, and disabled Android backup for app-private music files.
- System document picking, without broad audio-library/storage or microphone permissions.
- In-app privacy text, session consent before online lyric transmission, cached translations, and local deletion controls.
- Android uses on-device Google ML Kit Translation, with first-use Wi-Fi model downloads. Browser/iOS retain the optional self-hosted LibreTranslate integration. Real device model output and server hosting remain unverified here.

New ordinary mobile apps currently need to target Android 16/API 36 or higher. The configured target must still be verified in the built manifest. [Google target API requirements](https://support.google.com/googleplay/android-developer/answer/11926878?hl=en)

## Before building the release

1. Pick the final app name and a permanent, unique Android package identifier. The current `com.verse.languageplayer` identifier is provisional; do not publish under it until ownership and naming are settled.
2. Provide the public developer name and support/privacy contact email. Add them to `src/privacy.ts` and the policy page, then rebuild the preview and native app.
3. Use Node 22.13+, install dependencies, generate a lockfile, run `npx expo install --check`, and resolve all `npm run typecheck` / Expo Doctor errors.
4. Add the final launcher/adaptive icon, screenshots, feature graphic, short description, and full store description. Describe local imports accurately. Do not advertise automatic translation until it is connected and tested.
5. Run and verify the self-hosted translation stack using [server/README.md](server/README.md), then set the app’s production HTTPS backend URL before rebuilding. No provider key is needed. Test actual installed language pairs, translation quality, consent decline/revoke, cancellation, failures, and offline caching. The standard setup does not include Tamil/Telugu online models; label availability accurately. Review model/engine licenses, privacy text, hosting logs, and Data safety answers. Add deployment-appropriate access controls and shared usage limits before public release.

## Test the Android build

```bash
npx eas-cli login
npx eas-cli build:configure
npm run build:android:preview
```

Choose or confirm signing credentials in your own Expo account. Install the generated APK on physical devices and test: first launch; MP3/M4A/WAV picking; picker cancellation and cloud documents; large/corrupt files; plain and timed lyrics; non-Latin text; exact line replay; translations on/off; long press; persistence after force-stop/restart; full and nearly-full storage; deletion; screen readers; phone calls/audio interruptions; and release-mode startup.

Inspect the merged manifest for unexpected permissions. Verify native library compatibility on 64-bit devices with 16 KB memory pages using Android's guidance and Play's checks; the app bundle has not been inspected here. [Android page-size support](https://developer.android.com/guide/practices/page-sizes)

## Prepare Play Console

Create/verify your developer account and app, then complete the listing, content rating, audience, ads declaration, app-access questions, and accurate Data safety information. The current source stores music locally, has no analytics, and sends lyric text to the configured self-hosted model server only after session consent. Verify the deployed service, hosting/network logs, and bundled SDKs before answering the form.

Google requires a public privacy-policy URL and policy text or a link within the app, including a privacy contact and retention/deletion information. The in-app text is a starting draft; it is not publicly hosted and still needs developer contact information. [Google User Data policy](https://support.google.com/googleplay/android-developer/answer/10144311?hl=en)

Some personal developer accounts must finish a closed test with at least 12 testers continuously opted in for 14 days before applying for production access. Confirm the requirements shown for your account. [Google testing requirements](https://support.google.com/googleplay/android-developer/answer/14151465?hl=en)

## Produce and upload the app bundle

```bash
npm run build:android
```

Download the signed `.aab` from your EAS build and upload it to a Play Console testing release. Complete Play's pre-launch report and required testing, then request production review. An APK from the preview profile is for device testing; use the production app bundle for Play submission. [Expo's manual submission guide](https://docs.expo.dev/submit/android-manual/)

No signing keys, service-account credentials, Expo project ownership, public policy hosting, or store submissions have been created by this task. No production release has been published.
