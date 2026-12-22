import { spawnSync } from 'node:child_process';
import { mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
function run(command, args, cwd = root) {
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', env: { ...process.env, CI: '1' }, shell: process.platform === 'win32' });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

run(process.execPath, ['scripts/prepare-android-assets.mjs']);
run('npx', ['expo', 'prebuild', '--platform', 'android', '--no-install']);
run(process.platform === 'win32' ? 'gradlew.bat' : './gradlew', [
  'assembleRelease', '-PreactNativeArchitectures=arm64-v8a,armeabi-v7a', '--max-workers=2',
], fileURLToPath(new URL('../android/', import.meta.url)));
await mkdir(new URL('../artifacts/', import.meta.url), { recursive: true });
await copyFile(new URL('../android/app/build/outputs/apk/release/app-release.apk', import.meta.url), new URL('../artifacts/Verse-MLKit-test.apk', import.meta.url));
console.log('Test APK: artifacts/Verse-MLKit-test.apk (bundled JavaScript, test signing).');
