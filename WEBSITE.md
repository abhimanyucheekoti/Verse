# Share the Verse showcase

The repository includes a responsive product/engineering portfolio page in `showcase/`, with the actual browser player embedded and available full-screen. The public build explicitly disables external translation calls: sample sessions and user-supplied translations work, and uploaded files remain local to the visitor's browser.

## GitHub Pages

The workflow `.github/workflows/pages.yml` validates the app, builds the site, and publishes to GitHub Pages on pushes to `main`. Enable the Pages publishing source once in the repository:

1. Open **Settings → Pages**.
2. Under **Build and deployment**, set **Source → GitHub Actions**.
3. Open **Actions → Validate Verse and publish showcase** and rerun the deployment if the first attempt preceded Pages setup.

After a successful deployment, the expected site URL is:

`https://abhimanyucheekoti.github.io/Verse/`

This is an expected address, not a claim that a deployment has completed. Verify the Pages workflow's successful deployment before sharing it. The build uses relative paths so the player and assets work under the `/Verse/` subdirectory.

## Build locally

```bash
npm install
npm run build:showcase
```

Output is `dist/showcase/`. It contains the landing page, social preview image, and a self-contained browser demo at `demo/index.html`. It can also be uploaded to another static web host. For another domain, set `PUBLIC_SITE_URL` before building so social metadata uses the correct URL.

Original demo audio is generated during installation/builds with Node built-ins; the source repository does not need a large generated WAV. The public demo uses no accounts, no private environment values, and no provider credentials.

## What the website presents

- Side-by-side sample lyrics and translations, pronunciation on supported sample sessions, line replay, and long-press exploration.
- Browser-local audio/lyrics import and saved phrases.
- The React Native app, TypeScript lyric model, local persistence, and self-hosted Node/LibreTranslate architecture.
- 43 app/backend checks and 7 PC-launcher checks passing locally. Provider/model responses are simulated in automated translation tests.
- Explicit limitations: no connected public translation backend, no verified native device build, and no Play Store release yet.

Native rendering and browser interaction checks have not run in the restricted development environment. Review the site in a real browser before using it in job applications.
