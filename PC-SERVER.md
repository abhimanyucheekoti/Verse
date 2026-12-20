# Use this PC as the Verse translation server

Use a Linux PC with Docker Engine, Docker Compose, and Python 3. The PC profile uses one LibreTranslate model worker and two CPUs to reduce duplicated memory and CPU use. Real model performance depends on the host and remains unverified.

Run the launcher from a desktop terminal with access to Docker and the PC network. It checks access and detects the actual private LAN address before changing configuration.

## Start

```bash
cd Verse
npm run pc:server
```

No API key is needed. This launcher:

1. Checks Docker access before changing files.
2. Finds a private IPv4 address on a physical Wi-Fi/Ethernet interface, preferring the default route. Docker bridges and VPN interfaces are excluded.
3. Updates the app/preview backend URLs and allowed browser origins in the ignored `.env`. Unrelated settings are preserved. An existing file is backed up once as `.env.pc-backup`, with private permissions.
4. Starts `compose.yaml` plus the PC profile in `compose.pc.yaml`. Only the Verse API is bound to the detected private LAN address; the raw model engine stays inside Docker.
5. Checks readiness and prints the exact address to open on your phone.

The first start downloads container images and models. Keep the terminal open until setup finishes; it can take several minutes or longer. Model files and aggregate usage data persist in Docker volumes.

If detection chooses the wrong network, specify the PC's actual Wi-Fi address:

```bash
npm run pc:server -- --address YOUR_PC_PRIVATE_IP
```

Do not type the example placeholder literally. Find the address in your PC's Wi-Fi/Ethernet settings. The launcher accepts private IPv4 addresses only. If Docker is unavailable in your desktop terminal too, start Docker and ensure your account has normal Docker access before rerunning; this launcher does not change daemon/socket permissions.

## Check from the phone

Connect the phone to the **same Wi-Fi**. Open the exact `/healthz` address printed by the launcher; it should return `{"ok":true}`. `/v1/languages` shows the actual installed model pairs. If it fails, check the PC firewall's TCP 8080 access on your private LAN, Wi-Fi client isolation, and VPN settings. The launcher does not modify firewall/router settings or open an internet tunnel.

Restart Expo/Vite after launching so they read the new backend URL. The mobile app still needs a compatible Expo environment; use the project's declared Node 22.13+ version for native development. The translation containers themselves include Node and do not depend on the PC's Node version.

Keep the PC powered on, awake, and connected while using it. Containers use `restart: unless-stopped`; restarting after a reboot also depends on Docker being started. If your router changes the PC's IP, rerun the launcher and restart the app's development server.

## Stop and diagnose

```bash
npm run pc:server:stop
docker compose -f compose.yaml -f compose.pc.yaml ps
docker compose -f compose.yaml -f compose.pc.yaml logs --tail=100
```

Stopping preserves model and usage volumes. The `.env.pc-backup` preserves the original environment file if you need to restore it manually.

This setup is for local-network development. A Play Store app reaching this PC from outside your Wi-Fi still needs an internet-accessible HTTPS endpoint, suitable access controls, and reliable uptime. None of those public-network changes are made by the launcher. See [server/README.md](server/README.md) for the engine setup and [RELEASE.md](RELEASE.md) for publishing requirements.
