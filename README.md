# Verse — music, understood

A React Native / Expo mobile-player prototype for Android and iPhone. “Verse” is a working name.

[Live portfolio website](https://abhimanyucheekoti.github.io/Verse/) · [Open the player demo](https://abhimanyucheekoti.github.io/Verse/demo/index.html) · [Publishing guide](WEBSITE.md)

This project grew from an original product idea and was implemented with AI-assisted development. It includes a [portfolio website and publishing workflow](WEBSITE.md), alongside the native app, browser demo, translation server, and tests.

## Android APK with Google ML Kit

Android now translates imported lyrics on the phone using Google ML Kit. First use downloads language models over Wi-Fi; downloaded language pairs work offline. No API key or translation server is needed for Android. [Download the test APK artifact](https://github.com/abhimanyucheekoti/Verse/actions/runs/51056527888/artifacts/17547810001) (ZIP; extract the APK). See [APK installation and test instructions](ANDROID-TEST.md). The browser preview and iOS still use the optional server described below.

## Try it

Open [dist/Verse-preview.html](dist/Verse-preview.html) in a browser. It bundles the app preview and demo audio into one offline file; no server is needed. The preview uses React DOM and shares lyric, import-validation, and saved-phrase logic with the native app. It does not validate native rendering.

Choose **Discover → Add your own song**, or tap **+** in the native listening room / the upload icon in the browser listening room.

1. Choose an MP3, M4A, or WAV file, up to 100 MB. Codec playback depends on the device.
2. Set its title and source language.
3. Import UTF-8 `.txt` / `.lrc` lyrics, or paste the text.
4. Optionally supply a translation and its language. It needs one translated line per original line. Timed translations must use the same timestamps.
5. Tap **Add to my music**. The song opens in the player and appears under **My music**.

Native imports are copied into app-private persistent storage. Browser imports are stored in IndexedDB, with audio blobs kept out of localStorage. This is **local importing**, not a shared public music catalogue or server upload. Files and metadata remain available after reopening the app/browser, subject to device/browser storage limits and clearing. Importing itself does not send lyrics to a translation provider. Translation separately asks for permission for the current app session; Android asks before downloading ML Kit models and translating on device.

You can remove imported songs from My music. The original selected file is kept. Associated saved-phrase references are removed from the app library.

## Lyrics and translation

- Original lyrics are on the left and translations are on the right; each pair occupies one row so wrapping stays aligned.
- The full-translation switch hides the right column when off.
- Long-press any lyric for its translation and save/unsave actions. Untimed lines also open on a regular tap. Native accessibility exposes a Translate action; keyboard activation opens the sheet in the preview.
- LRC timestamps control highlighting, automatic following, short-tap seeking, and line replay. Plain text stays untimed: the app does **not** fabricate timing. Replay is disabled until valid timing and audio duration are available.
- Playback controls use the recording's real duration. Line replay stops at the next cue or the recording's end. Full-track repeat turns off for line replay.
- Manually scrolling pauses automatic following; tap **Follow current line** to resume.
- Saved phrases persist on-device. Imported saved phrases restore with the custom catalogue.
- Android imported songs use on-device Google ML Kit Translation; browser/iOS use a self-hosted LibreTranslate backend requiring no API key. With full translation on, missing lines in the selected language are translated after consent. With it off, long-pressing a line translates just that line. Supplied translations are preserved, generated results are saved locally, and missing results never substitute demo text. You can cancel, retry, or turn off session permission under Privacy policy.

LRC supports `[mm:ss]`, `[mm:ss.xx]`, `[mm:ss.xxx]`, metadata headers, millisecond offsets, repeated timestamps for repeated lyrics, and empty timed cues for instrumental gaps. Invalid, negative, duplicate, or mixed timed/untimed lines are rejected. Blank lines in plain text are separators. Lyrics are limited to 1 MB, 2,000 cues, and 2,000 characters per line.

For an end-to-end import example, choose `assets/under-one-sky.wav`, set song language to English, import [examples/under-one-sky.en.lrc](examples/under-one-sky.en.lrc), and optionally add [examples/under-one-sky.de.txt](examples/under-one-sky.de.txt) as German. This is original instrumental practice material without sung vocals.

The four bundled demo sessions are Japanese, Korean, German, and Russian versions of one original eight-line verse with the same 48-second instrumental. Eight bundled translation languages are available: English, Hindi, Telugu, Tamil, German, Russian, Japanese, and Korean. Sample translations need native-speaker review before release. Pronunciation is available for non-Latin demo sources; imported pronunciation is not generated.

## Activate online translation

To use **this PC** as the server for a phone on the same Wi-Fi, run `npm run pc:server` from a regular desktop terminal with Docker access. It detects the private LAN address, configures the app URLs, and starts a PC profile with one model worker. See [PC-SERVER.md](PC-SERVER.md). This coding session cannot access the Docker daemon, so it has not started the services.

Start the self-hosted engine and Verse API on your own Docker-enabled computer/server:

```bash
npm run translation:up
```

**No API key is required.** Point the app's `EXPO_PUBLIC_TRANSLATION_API_URL` and browser preview's `VITE_TRANSLATION_API_URL` at your backend, then restart/rebuild. See [server/README.md](server/README.md) for the complete setup. A real server/model run has not been verified here; models have not been downloaded in this restricted environment. Hosting and compute are still needed, and uncached translation requires reaching that server.

The standard model setup includes English, Hindi, German, Russian, Japanese, and Korean. Tamil and Telugu remain supported for manual/bundled translations; online translation requires additional compatible models. The app discovers actual installed language pairs and marks unsupported choices **Manual only**. It does not silently send unsupported requests or substitute sample text.

The backend receives lyric text and the language pair; it does not receive audio, titles, paths, or timestamps. The supplied implementation batches and deduplicates text, limits sizes/concurrency/rates, reserves a daily resource quota on persistent storage, and does not log lyric bodies. Review deployment logs, model licenses, privacy details, and access controls before release.

## Run on a phone

Use Node **22.13 or newer** and npm. Dependencies are pinned to Expo SDK 54's compatible module ranges.

```bash
cd Verse
npm install
npx expo install --check
npm run typecheck
npm start
```

Use the standalone test APK for Android ML Kit translation; Expo Go cannot load the custom native translator. The remaining screens can use an SDK 54-compatible Expo Go client or a development build. See [Expo's version guidance](https://docs.expo.dev/troubleshooting/expo-go-version-mismatch/). Android emulator execution needs the Android SDK; iOS simulator execution requires macOS/Xcode.

Use the declared Node version before installing dependencies. GitHub Actions successfully installs dependencies, checks native TypeScript, builds the showcase, and passes all 50 automated app/backend/PC-launcher checks. The Android ML Kit test APK now compiles successfully and passes signing and package-content checks. Real model execution on a phone and visual/browser interaction checks remain unverified. Generate and commit the npm lockfile after a successful install; no lockfile has been fabricated.

## Validate and build

```bash
npm test                             # 52 data/import/translation/ML Kit adapter tests
npm run build:preview                # TypeScript + Vite + offline HTML
npm run build:showcase               # portfolio page and embedded demo
node scripts/check-native-syntax.mjs # native syntax only, not full type checking
npm run preview                      # development server, localhost:5173
npm run pc:server                    # configure/start this PC for same-Wi-Fi access
npm run test:pc                      # 7 PC-launcher checks
npm run build:android:local          # standalone ML Kit test APK (JDK/Android SDK required)
npm run build:android:preview        # EAS internal-test APK
npm run build:android                # EAS production Android App Bundle
```

EAS builds require internet, an Expo account, and project/signing setup. A test-signed standalone Android APK is available through [the ML Kit build](https://github.com/abhimanyucheekoti/Verse/actions/runs/51056527888); production signing and store publishing are still separate. See [RELEASE.md](RELEASE.md) for remaining Google Play work; this prototype is **not yet verified for store submission**.

Automated tests include the client/HTTP handler/engine/cache path with a **simulated LibreTranslate engine**, model-pair availability, validation, cancellation, absence of API keys, rate limits, concurrency, and quota persistence. They do not verify downloaded model output or native rendering.

Optional browser tests: install Python Playwright/Chromium, build the preview, then run `python scripts/smoke_preview.py`. These checks exercise translation, long press, local imports, storage across reloads, playback, deletion, and narrow layouts. They remain unexecuted in this restricted environment.

`App.tsx` contains the native screens. `src/imports.ts` validates lyrics and imports. `src/nativeImports.ts` manages the system picker and persistent files. `web/importRepository.ts` manages browser IndexedDB/audio blobs. `src/useNativeAudio.ts` and `web/useAudio.ts` handle actual recording duration and cue replay. `src/translation.ts` and `src/useTranslation.ts` handle online translation and cached updates; `server/` contains the backend. `src/privacy.ts` supplies the in-app privacy text; add developer contact details before release. The original demo instrumental can be regenerated using `python3 scripts/generate_audio.py`.
