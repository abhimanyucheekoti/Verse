# Translation without an API key

Verse now uses **self-hosted LibreTranslate**. No Google account, provider billing account, or API key is required. You still need a computer/server to run the engine; hosting, storage, and electricity are separate costs. This is server-based translation, not an on-device/offline translator. Previously saved translations remain readable offline.

Self-hosted LibreTranslate does not require a key by default. The public service at libretranslate.com has different access requirements and is not used by this setup. [LibreTranslate API documentation](https://docs.libretranslate.com/guides/api_usage/)

**The model containers have not been downloaded or started in this restricted workspace.** The Compose configuration, app build, and simulated-engine tests pass; real model output, resource use, Android rendering, and performance remain unverified.

## Start the keyless stack

For this PC and a phone on the same Wi-Fi, use `npm run pc:server` instead; it configures the LAN address and a single-worker PC profile automatically. See [PC-SERVER.md](../PC-SERVER.md). The generic command below binds to localhost by default.

Install Docker with Compose on your own computer/server. From the project directory:

```bash
npm run translation:up
```

This runs the root `compose.yaml`: a LibreTranslate engine on the internal Docker network and the Verse API at `http://127.0.0.1:8080`. No `.env` file or secret is needed for this command. It downloads and keeps models in a Docker volume, then starts the Verse API after the engine is healthy. The initial download can be large and slow; inspect progress with:

```bash
docker compose logs -f libretranslate
```

The default image tag follows LibreTranslate's development example. Pin the tested image version/digest and model set before a production deployment. The Compose service keeps the raw engine port private and disables its web UI and file-upload translation routes. [LibreTranslate installation options](https://docs.libretranslate.com/guides/installation/)

When ready, inspect:

```bash
curl http://127.0.0.1:8080/healthz
curl http://127.0.0.1:8080/v1/languages
```

To stop services while retaining model/usage volumes:

```bash
npm run translation:down
```

## Languages

The standard model setup loads English, Hindi, German, Russian, Japanese, and Korean. LibreTranslate can pivot through English when needed. **Tamil and Telugu are not in the standard model list**; they remain available for bundled/manual translations, while automatic translation needs compatible additional models. [Available models](https://docs.libretranslate.com/guides/supported_languages/)

Verse queries the engine's actual `/languages` results and target pairs rather than assuming all eight app languages work online. The language picker marks unavailable pairs **Manual only**. The backend returns HTTP 422 before transmitting lyrics to the engine or reserving usage for an unavailable pair. Additional compatible installed models are discovered automatically; cached capability information refreshes after 60 seconds.

## Point the app at your backend

Copy `.env.example` to `.env` in the project root and set these public URLs only:

```dotenv
VITE_TRANSLATION_API_URL=http://127.0.0.1:8080
EXPO_PUBLIC_TRANSLATION_API_URL=http://YOUR_COMPUTER_LAN_IP:8080
```

The browser uses localhost. A physical phone needs your computer's private LAN address; Android emulator development can use `10.0.2.2`. To expose the development API to your LAN, explicitly set `VERSE_BIND_ADDRESS=0.0.0.0` when starting Compose. The default loopback binding is intentionally local. Restart/rebuild Vite or Expo after changing build variables.

Release builds require an **HTTPS** backend URL. Set `EXPO_PUBLIC_TRANSLATION_API_URL` in the EAS production build environment, and set the Vite equivalent when building the browser preview. For a local-file HTML preview, the browser sends Origin `null`; prefer a Vite-served preview with an explicit origin. Only allow `null` for private development tests.

The app asks permission before sending lyric text. Full mode translates missing lines in the selected song/language; line mode translates lines you open. Successful results merge into local storage without overwriting supplied translations or changing timestamps/playback. You can decline, cancel, or revoke session permission under Privacy policy. Checking model availability sends no lyric text.

## Run the Node API separately

If you already run your own LibreTranslate instance, use Node 22.13+:

```bash
cp server/.env.example server/.env
npm run server
```

Set `LIBRETRANSLATE_URL` in that ignored server file, for example `http://127.0.0.1:5000`. Configure the instance without API-key enforcement. This adapter never supplies a key and does not fall back to a paid/public translation service. The Node API uses built-ins and requires no additional server npm dependencies.

## HTTP contract and limits

- `GET /healthz`: ready only when compatible engine model metadata is available.
- `GET /v1/languages`: `{ "provider": "libretranslate", "languages": [{ "code": "en", "name": "English", "targets": ["de"] }] }`.
- `POST /v1/translate`: `{ "source": "en", "target": "de", "lines": ["The night is quiet"] }`.
- Translation response: `{ "source": "en", "target": "de", "translations": ["Die Nacht ist still"], "provider": "libretranslate" }`.

Requests accept at most 2,000 lines, 2,000 UTF-16 code units per source line, 25,000 Unicode characters, and 256 KB JSON. Repeated choruses are deduplicated, empty cues preserved, and requests batched at 128 segments / 4,500 characters. A single-segment engine response can be a string; multi-segment responses must match the original count. LibreTranslate plain text is preserved without HTML unescaping.

The supplied API allows two concurrent translations and 15 requests / 30,000 input characters per connection IP per minute. The default daily character reservation is 100,000, adjustable with `VERSE_DAILY_CHARACTERS` for Compose or `DAILY_TRANSLATION_CHARACTERS` for a standalone API. Failed/cancelled requests do not refund reservations. These are resource limits, not a billing arrangement.

The quota file supports **one API process/replica on one persistent volume**. Scaling needs a shared transactional quota store. Reverse proxies currently share the connection-IP limit because arbitrary forwarded headers are not trusted.

## Hosting and release

Keep the raw LibreTranslate engine private, put HTTPS in front of the Verse API, configure `VERSE_WEB_ORIGINS` for your web origins, and retain the model/usage volumes. The service is a limited prototype, not a caller authentication system. Add deployment-appropriate access controls/app attestation and shared usage limits before exposing it to a public store audience. Review actual engine/model licenses, resource use, hosting logs, privacy contact details, and retention before release.

Only lyric text and source/target languages reach the model engine. Audio, paths, titles, and timestamps stay on the device. The supplied API does not log lyric bodies or persist translation text. Hosting and engine request logs must be reviewed for the deployed system. No Google requests, provider credentials, public deployment, or Android build were created here.

Run `npm test` for the full 43 tests; they use a simulated LibreTranslate engine, not downloaded models.
