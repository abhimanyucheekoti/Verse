// Reproducible original demo audio, generated instead of committing a large binary.
// Uses only Node built-ins so a fresh npm install prepares native and web assets.
import { mkdir, writeFile } from 'node:fs/promises';

const rate = 22050, duration = 48;
const frequency = midi => 440 * 2 ** ((midi - 69) / 12);
const chords = [[48, 55, 60, 64], [45, 52, 57, 60], [41, 48, 53, 57], [43, 50, 55, 59]].map(chord => chord.map(frequency));
const melody = [72, 76, 79, 76, 74, 72, 69, 72, 76, 79, 81, 79, 76, 74, 72, 67].map(frequency);
const dataBytes = rate * duration * 2;
const audio = Buffer.alloc(44 + dataBytes);
audio.write('RIFF', 0); audio.writeUInt32LE(36 + dataBytes, 4); audio.write('WAVEfmt ', 8);
audio.writeUInt32LE(16, 16); audio.writeUInt16LE(1, 20); audio.writeUInt16LE(1, 22);
audio.writeUInt32LE(rate, 24); audio.writeUInt32LE(rate * 2, 28); audio.writeUInt16LE(2, 32); audio.writeUInt16LE(16, 34);
audio.write('data', 36); audio.writeUInt32LE(dataBytes, 40);
for (let n = 0; n < rate * duration; n++) {
  const t = n / rate, local = t % 6;
  const envelope = Math.min(local / .8, 1) * Math.min((6 - local) / .8, 1);
  const pad = chords[Math.floor(t / 6) % 4].reduce((sum, f) => sum + Math.sin(2 * Math.PI * f * t) + .18 * Math.sin(2 * Math.PI * f * 2.003 * t), 0) * .027 * envelope;
  const noteT = t % 1.5, note = melody[Math.floor(t / 1.5) % melody.length];
  const noteEnvelope = (1 - Math.exp(-noteT * 45)) * Math.exp(-noteT * 2.6);
  const bell = (Math.sin(2 * Math.PI * note * t) + .2 * Math.sin(2 * Math.PI * note * 2 * t)) * noteEnvelope * .1;
  const pulse = t % .75;
  const kick = Math.sin(2 * Math.PI * (49 * pulse + 22 * (1 - Math.exp(-pulse * 18)) / 18)) * Math.exp(-pulse * 18) * .05;
  const fade = Math.min(t / 1.5, 1, (duration - t) / 2);
  audio.writeInt16LE(Math.trunc(Math.max(-1, Math.min(1, (pad + bell + kick) * fade)) * 32767), 44 + n * 2);
}
await mkdir(new URL('../assets/', import.meta.url), { recursive: true });
await writeFile(new URL('../assets/under-one-sky.wav', import.meta.url), audio);
console.log('Generated original demo audio: 48 seconds.');
