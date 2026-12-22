# ML Kit Android test APK

Android uses Google ML Kit Translation (`com.google.mlkit:translate:17.0.3`) through the local Expo module in `modules/verse-translation`. Google Translate powers automatic translation on the phone; see [Google's translation information](https://cloud.google.com/translate). No API key, Expo account, or PC translation server is needed to use the installed APK.

## Verified build

[Download Verse-MLKit-test-apk](https://github.com/abhimanyucheekoti/Verse/actions/runs/51056527888/artifacts/17547810001) (ZIP, approximately 36 MB; GitHub sign-in may be required). Built from commit `704be8fa658b72c141c2209b6e870bd621e8ec42` on December 22, 2026. The [successful build](https://github.com/abhimanyucheekoti/Verse/actions/runs/51056527888) passed all 52 application/adapter tests, full native TypeScript checks, Expo dependency compatibility, native compilation, signing verification, and ARM64/ARM32 ML Kit library and JavaScript-bundle checks. The artifact is retained until January 21, 2027. Physical-device model execution has not been verified in this environment.

## Install and test

1. Download the **Verse-MLKit-test-apk** artifact from the successful **Build ML Kit test APK** GitHub Actions run. Unzip it and install `Verse-MLKit-test.apk` on an Android phone (Android 7/API 24 or newer). Allow installation from your browser/file manager when Android asks.
2. Open **Discover → Add your own song**. Pick an audio file, choose its actual language, and paste/import lyrics. Leave the supplied translation empty to test ML Kit. The bundled demo songs already contain translations and do not call ML Kit.
3. Choose the target language and tap **Translate with Google**, or enable side-by-side translation. Accept the on-device translation prompt. Keep Wi-Fi on for the first model download, which can take a few minutes. Models are about 30 MB each. Support is read from the installed SDK, including Tamil/Telugu when available.
4. Check the full-song translation, then turn side-by-side off and long-press a missing line in another language to test single-line translation. Supplied and already cached translations are preserved.
5. After downloading the language pair, enable airplane mode and import another short song with new lyrics in that pair. Translate it to verify actual offline inference, not just cached display.
6. Test cancellation, retry after a disconnected first download, switching tracks/languages during translation, restarting the app, and reopening saved translations. Cancellation stops subsequent lines/results; a model download already started by ML Kit can finish.

This is a test-signed standalone release APK with its JavaScript bundled. It does not need Metro or Expo Go. An older Verse install signed with a different key must be removed before installing this build; removing it deletes its local library. This artifact is for device testing, not Play Store submission.

## Rebuild

With Node 22.13+, JDK 17, Android SDK 36, and network access for dependencies:

```bash
npm install
npm test
npm run typecheck
npm run build:android:local
```

Output: `artifacts/Verse-MLKit-test.apk`. Native build preparation downloads Google's official attribution image and bundles it for offline display. The Expo local module is automatically linked during prebuild. Use the `preview` EAS profile as an alternative. The install hook also prepares the attribution image in cloud builds.

The dedicated GitHub workflow builds an APK on the isolated `codex/mlkit-translation-apk` branch, runs application/adapter tests and full native TypeScript checks, verifies APK signing, and checks that both ML Kit native libraries and the standalone JavaScript bundle are packaged. Device model downloads and translation quality still need physical-device testing.

The browser preview and iOS retain their existing optional LibreTranslate backend. Android does not fall back to that backend.
