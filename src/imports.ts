import { languageCodes, type Language, type LyricLine, type Track } from './catalog';
import type { TranslationPatch } from './translation';

export const MAX_AUDIO_BYTES = 100 * 1024 * 1024;
export const MAX_LYRICS_BYTES = 1024 * 1024;
const MAX_LINES = 2000;
export type AudioAttachment = { name: string; size: number; token: unknown };
export type ImportDraft = { title: string; language: Language; lyrics: string; translation: string; target: Language };
export interface ImportRepository {
  list(): Promise<Track[]>;
  add(track: Track, audio: AudioAttachment): Promise<Track>;
  remove(track: Track): Promise<void>;
  saveTranslations(trackId: string, target: Language, patch: TranslationPatch[]): Promise<Track>;
  release?(): void;
}

export function validateAudio(file: Pick<AudioAttachment, 'name' | 'size'>): void {
  if (!/\.(mp3|m4a|wav)$/i.test(file.name)) throw new Error('Choose an MP3, M4A, or WAV audio file.');
  if (!Number.isFinite(file.size) || file.size <= 0) throw new Error('This audio file is empty or its size could not be read.');
  if (file.size > MAX_AUDIO_BYTES) throw new Error('Choose an audio file smaller than 100 MB.');
}

export function parseLyrics(input: string): { text: string; start: number | null }[] {
  if (input.length > MAX_LYRICS_BYTES) throw new Error('Lyrics must be smaller than 1 MB.');
  if (input.includes('\uFFFD') || input.includes('\0')) throw new Error('Save the lyrics as a UTF-8 text file and try again.');
  const raw = input.replace(/^\uFEFF/, '').split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  let offset = 0;
  for (const line of raw) {
    if (/^\[offset:/i.test(line)) {
      const match = line.match(/^\[offset:([+-]?\d+)\]$/i);
      if (!match) throw new Error('The LRC offset must be an integer in milliseconds.');
      offset = Number(match[1]) / 1000;
    }
  }
  const content = raw.filter(line => !/^\[(?:ar|ti|al|by|re|ve|length|offset):.*\]$/i.test(line));
  if (!content.length) throw new Error('Add at least one lyric line.');
  const timed = content.some(line => /^\[\d/.test(line));
  const result: { text: string; start: number | null }[] = [];
  for (const line of content) {
    if (!timed) { result.push({ text: line, start: null }); continue; }
    const tags = line.match(/^(?:\[\d{1,4}:\d{2}(?:\.\d{1,3})?\])+/)?.[0];
    if (!tags) throw new Error('Every LRC lyric line needs a timestamp such as [00:12.50]. Use plain text for untimed lyrics.');
    const text = line.slice(tags.length).trim();
    for (const match of tags.matchAll(/\[(\d+):(\d{2})(?:\.(\d{1,3}))?\]/g)) {
      const seconds = Number(match[2]);
      if (seconds >= 60) throw new Error('LRC seconds must be between 00 and 59.');
      const start = Math.round((Number(match[1]) * 60 + seconds + Number(`0.${match[3] ?? '0'}`) + offset) * 1000) / 1000;
      if (start < 0 || start >= 86400) throw new Error('LRC timestamps, including the offset, must be between zero and 24 hours.');
      // Empty cues preserve instrumental gaps and clear the previous highlighted line.
      result.push({ text, start });
    }
  }
  if (!result.some(line => line.text)) throw new Error('Add at least one non-empty lyric line.');
  if (result.length > MAX_LINES || result.some(line => line.text.length > 2000)) throw new Error('Use at most 2,000 lines, each shorter than 2,000 characters.');
  if (timed) {
    result.sort((a, b) => a.start! - b.start!);
    if (result.some((line, i) => i > 0 && line.start === result[i - 1].start)) throw new Error('Each LRC timestamp must be unique. Combine simultaneous lyrics into one line.');
  }
  return result;
}

export function makeImportedTrack(draft: ImportDraft, id: string): Track {
  if (!/^local-[a-z0-9-]+$/.test(id)) throw new Error('Invalid local song identifier.');
  if (!languageCodes.includes(draft.language) || !languageCodes.includes(draft.target)) throw new Error('Choose a supported language.');
  const title = draft.title.trim();
  if (!title || title.length > 120) throw new Error('Give the song a title between 1 and 120 characters.');
  const original = parseLyrics(draft.lyrics);
  const translated = draft.translation.trim() ? parseLyrics(draft.translation) : null;
  if (translated && draft.language === draft.target) throw new Error('Choose a translation language different from the song language.');
  if (translated && translated.length !== original.length) throw new Error('Original and translated lyrics must have the same number of lines.');
  if (translated && original[0].start !== null && translated[0].start !== null && original.some((line, i) => line.start !== translated[i].start)) throw new Error('Timed translations must use the same timestamps as the original lyrics.');
  const lines: LyricLine[] = original.map((line, i) => ({ ...line, translations: translated ? { [draft.target]: translated[i].text } : {} }));
  return { id, title, language: draft.language, subtitle: 'Your music', mood: original[0].start === null ? 'Untimed lyrics' : 'Timed lyrics', color: '#b7dbcc', symbol: '♪', imported: true, lines };
}

export function validImportedTrack(value: unknown): value is Track {
  if (!value || typeof value !== 'object') return false;
  const t = value as Track;
  if (t.imported !== true || typeof t.id !== 'string' || !/^local-[a-z0-9-]+$/.test(t.id) || !languageCodes.includes(t.language) || typeof t.title !== 'string' || !t.title.trim() || t.title.length > 120) return false;
  if (typeof t.audioUri !== 'string' || !t.audioUri || t.subtitle !== 'Your music' || !['Untimed lyrics', 'Timed lyrics'].includes(t.mood) || t.color !== '#b7dbcc' || t.symbol !== '♪') return false;
  if (!Array.isArray(t.lines) || !t.lines.length || t.lines.length > MAX_LINES) return false;
  const timed = t.lines[0]?.start !== null;
  return t.lines.some(line => !!line?.text) && t.lines.every((line, i) => {
    if (!line || typeof line.text !== 'string' || line.text.length > 2000 || !line.translations || typeof line.translations !== 'object' || Array.isArray(line.translations)) return false;
    if (timed ? typeof line.start !== 'number' || !Number.isFinite(line.start) || line.start < 0 || line.start >= 86400 || (i > 0 && line.start <= t.lines![i - 1].start!) : line.start !== null) return false;
    return Object.entries(line.translations).every(([code, text]) => languageCodes.includes(code as Language) && code !== t.language && typeof text === 'string' && text.length <= 8000);
  });
}
