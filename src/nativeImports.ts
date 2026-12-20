import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { MAX_LYRICS_BYTES, validImportedTrack, validateAudio, type AudioAttachment, type ImportRepository } from './imports';
import type { Track } from './catalog';
import { applyTranslationPatch } from './translation';

const KEY = 'verse:imports:v1';
function directory(): string {
  if (!FileSystem.documentDirectory) throw new Error('Device file storage is unavailable.');
  return `${FileSystem.documentDirectory}verse-imports/`;
}
async function manifest(): Promise<Track[]> {
  const raw = await AsyncStorage.getItem(KEY);
  const data: unknown = JSON.parse(raw ?? '[]');
  if (!Array.isArray(data)) throw new Error('The local library index could not be read.');
  const seen = new Set<string>();
  return data.filter((track): track is Track => {
    if (!validImportedTrack(track) || !track.audioUri!.startsWith(directory()) || seen.has(track.id)) return false;
    seen.add(track.id); return true;
  });
}
export const nativeImports: ImportRepository = {
  async list() {
    const list = await manifest();
    const checked = await Promise.all(list.map(async track => (await FileSystem.getInfoAsync(track.audioUri!)).exists ? track : null));
    return checked.filter((track): track is Track => track !== null);
  },
  async add(track, audio) {
    validateAudio(audio);
    if (typeof audio.token !== 'string') throw new Error('Choose the audio file again.');
    const dir = directory();
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
    const extension = audio.name.split('.').pop()!.toLowerCase();
    const saved = { ...track, audioUri: `${dir}${track.id}.${extension}` };
    try {
      const current = await manifest();
      await FileSystem.copyAsync({ from: audio.token, to: saved.audioUri });
      await AsyncStorage.setItem(KEY, JSON.stringify([saved, ...current]));
      if (FileSystem.cacheDirectory && audio.token.startsWith(FileSystem.cacheDirectory)) await FileSystem.deleteAsync(audio.token, { idempotent: true }).catch(() => {});
      return saved;
    } catch (error) {
      await FileSystem.deleteAsync(saved.audioUri, { idempotent: true }).catch(() => {});
      throw new Error(error instanceof Error ? `Could not save this song: ${error.message}` : 'The song could not be saved. Check device storage.');
    }
  },
  async remove(track) {
    // Delete the file first. If this fails, keep the visible record so removal can be retried.
    if (!track.audioUri?.startsWith(directory())) throw new Error('Invalid local audio location.');
    const current = await manifest();
    await FileSystem.deleteAsync(track.audioUri, { idempotent: true });
    await AsyncStorage.setItem(KEY, JSON.stringify(current.filter(t => t.id !== track.id)));
  },
  async saveTranslations(trackId, target, patch) {
    const current = await manifest();
    const original = current.find(track => track.id === trackId);
    if (!original) throw new Error('This song is no longer in your library.');
    const updated = applyTranslationPatch(original, target, patch);
    await AsyncStorage.setItem(KEY, JSON.stringify(current.map(track => track.id === trackId ? updated : track)));
    return updated;
  },
};

export async function pickAudio(): Promise<AudioAttachment | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: ['audio/*', 'application/octet-stream'], multiple: false, copyToCacheDirectory: true });
  if (result.canceled) return null;
  const asset = result.assets[0];
  const info = await FileSystem.getInfoAsync(asset.uri);
  const file = { name: asset.name, size: info.exists && !info.isDirectory ? info.size : asset.size ?? 0, token: asset.uri };
  validateAudio(file); return file;
}

export async function pickLyrics(): Promise<string | null> {
  const result = await DocumentPicker.getDocumentAsync({ type: '*/*', multiple: false, copyToCacheDirectory: true });
  if (result.canceled) return null;
  const asset = result.assets[0];
  if (!/\.(txt|lrc)$/i.test(asset.name)) throw new Error('Choose a .txt or .lrc lyrics file saved as UTF-8.');
  const info = await FileSystem.getInfoAsync(asset.uri);
  if (!info.exists || info.isDirectory || info.size > MAX_LYRICS_BYTES) throw new Error('Choose a lyrics file smaller than 1 MB.');
  try { return await FileSystem.readAsStringAsync(asset.uri, { encoding: FileSystem.EncodingType.UTF8 }); }
  finally {
    if (FileSystem.cacheDirectory && asset.uri.startsWith(FileSystem.cacheDirectory)) await FileSystem.deleteAsync(asset.uri, { idempotent: true }).catch(() => {});
  }
}
