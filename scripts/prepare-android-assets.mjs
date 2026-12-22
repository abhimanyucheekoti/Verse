import { readFile, writeFile } from 'node:fs/promises';

// Keep Google's official attribution graphic intact and bundle it so attribution
// stays visible alongside translations when the phone is offline.
const destination = new URL('../assets/google-translate-attribution.png', import.meta.url);
try {
  await readFile(destination);
} catch {
  const response = await fetch('https://docs.cloud.google.com/static/translate/images/text-attribution.png', { signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`Could not download Google Translate attribution (${response.status}).`);
  const image = Buffer.from(await response.arrayBuffer());
  if (image.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error('Google Translate attribution was not a PNG image.');
  await writeFile(destination, image);
}
console.log('Official Google Translate attribution is ready for offline Android use.');
