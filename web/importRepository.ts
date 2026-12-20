import type { Track } from '../src/catalog';
import { validImportedTrack, validateAudio, type ImportRepository } from '../src/imports';
import { applyTranslationPatch } from '../src/translation';

type Record = { id: string; track: Track; audio: Blob };
let connection: Promise<IDBDatabase> | null = null;
const urls = new Map<string, string>();
function database(): Promise<IDBDatabase> {
  if (!connection) connection = new Promise<IDBDatabase>((resolve, reject) => {
    if (!globalThis.indexedDB) { reject(new Error('This browser does not support local music storage.')); return; }
    const request = indexedDB.open('verse-local-music', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('songs', { keyPath: 'id' });
    request.onsuccess = () => { request.result.onversionchange = () => { request.result.close(); connection = null; }; resolve(request.result); };
    request.onerror = () => reject(new Error('Could not open local music storage. Check browser storage permissions.'));
    request.onblocked = () => reject(new Error('Close other Verse windows, then reopen this preview.'));
  }).catch(error => { connection = null; throw error; });
  return connection;
}
async function transact<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await database();
  return new Promise<T>((resolve, reject) => {
    const transaction = db.transaction('songs', mode);
    const request = action(transaction.objectStore('songs'));
    transaction.oncomplete = () => resolve(request.result);
    transaction.onabort = transaction.onerror = () => reject(new Error('Local storage failed. Your browser may be out of space.'));
  });
}
function release(id: string) { const uri = urls.get(id); if (uri) URL.revokeObjectURL(uri); urls.delete(id); }
function playable(record: Record): Track {
  release(record.id);
  const uri = URL.createObjectURL(record.audio); urls.set(record.id, uri);
  return { ...record.track, audioUri: uri };
}
export const browserImports: ImportRepository = {
  async list() {
    const records = await transact<Record[]>('readonly', store => store.getAll());
    return records.filter(record => record && record.id === record.track?.id && validImportedTrack(record.track) && record.audio instanceof Blob && record.audio.size > 0).map(playable);
  },
  async add(track, audio) {
    validateAudio(audio);
    if (!(audio.token instanceof Blob)) throw new Error('Choose the audio file again.');
    const record = { id: track.id, track: { ...track, audioUri: 'stored-locally' }, audio: audio.token };
    await transact('readwrite', store => store.add(record));
    return playable(record);
  },
  async remove(track) {
    await transact('readwrite', store => store.delete(track.id)); release(track.id);
  },
  async saveTranslations(trackId, target, patch) {
    const db = await database();
    const updated = await new Promise<Track>((resolve, reject) => {
      const transaction = db.transaction('songs', 'readwrite');
      const store = transaction.objectStore('songs');
      const read = store.get(trackId);
      let result: Track;
      let failure = 'The translation could not be saved on this device.';
      read.onsuccess = () => {
        try {
          const record = read.result as Record | undefined;
          if (!record || !validImportedTrack(record.track)) throw new Error('This song is no longer in your library.');
          result = applyTranslationPatch(record.track, target, patch);
          store.put({ ...record, track: result });
        } catch (error) { failure = error instanceof Error ? error.message : failure; transaction.abort(); }
      };
      transaction.oncomplete = () => resolve(result);
      transaction.onerror = transaction.onabort = () => reject(new Error(failure));
    });
    const uri = urls.get(trackId);
    if (!uri) throw new Error('Reopen this song to view the saved translation.');
    return { ...updated, audioUri: uri };
  },
  release() { for (const id of urls.keys()) release(id); },
};
