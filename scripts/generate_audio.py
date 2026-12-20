"""Generate an original 48-second instrumental demo. No downloaded recordings."""
from pathlib import Path
import math
import struct
import wave

RATE = 22050
DURATION = 48
OUT = Path(__file__).resolve().parents[1] / 'assets' / 'under-one-sky.wav'

def frequency(midi):
    return 440 * 2 ** ((midi - 69) / 12)

# Warm pads and a sparse pentatonic melody. Each practice line is six seconds.
chords = [(48, 55, 60, 64), (45, 52, 57, 60), (41, 48, 53, 57), (43, 50, 55, 59)]
melody = [72, 76, 79, 76, 74, 72, 69, 72, 76, 79, 81, 79, 76, 74, 72, 67]
samples = []
for n in range(RATE * DURATION):
    t = n / RATE
    chord = chords[int(t / 6) % 4]
    local = t % 6
    pad_env = min(local / .8, 1) * min((6 - local) / .8, 1)
    pad = sum(math.sin(2 * math.pi * frequency(m) * t) + .18 * math.sin(2 * math.pi * frequency(m) * 2.003 * t) for m in chord) * .027 * pad_env
    note_t = t % 1.5
    note = melody[int(t / 1.5) % len(melody)]
    env = (1 - math.exp(-note_t * 45)) * math.exp(-note_t * 2.6)
    bell = (math.sin(2 * math.pi * frequency(note) * t) + .2 * math.sin(2 * math.pi * frequency(note) * 2 * t)) * env * .10
    pulse_t = t % .75
    kick = math.sin(2 * math.pi * (49 * pulse_t + 22 * (1 - math.exp(-pulse_t * 18)) / 18)) * math.exp(-pulse_t * 18) * .05
    fade = min(t / 1.5, 1, (DURATION - t) / 2)
    samples.append(struct.pack('<h', int(max(-1, min(1, (pad + bell + kick) * fade)) * 32767)))
with wave.open(str(OUT), 'wb') as audio:
    audio.setnchannels(1)
    audio.setsampwidth(2)
    audio.setframerate(RATE)
    audio.writeframes(b''.join(samples))
print(f'Created {OUT.name}: {DURATION}s, {OUT.stat().st_size:,} bytes')
