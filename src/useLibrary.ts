import { useEffect, useRef, useState } from 'react';
import { phraseKey, readSaved, tracks, type SavedPhrase, type Track } from './catalog';

export interface Storage {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
}

export function useLibrary(storage: Storage, availableTracks: readonly Track[] = tracks, enabled = true) {
  const [saved, setSaved] = useState<SavedPhrase[]>([]);
  const [ready, setReady] = useState(false);
  const [storageError, setStorageError] = useState('');
  const current = useRef<SavedPhrase[]>([]);
  const writes = useRef<Promise<void>>(Promise.resolve());
  const catalog = useRef(availableTracks); catalog.current = availableTracks;

  useEffect(() => {
    if (!enabled) return;
    let mounted = true;
    storage.getItem('verse:phrases:v1').then(raw => {
      if (mounted) { current.current = readSaved(raw, catalog.current); setSaved(current.current); }
    }).catch(() => {
      if (mounted) setStorageError('Saved phrases could not be loaded. Saving is unavailable.');
    }).finally(() => { if (mounted) setReady(true); });
    return () => { mounted = false; };
  }, [storage, enabled]);

  function persist(next: SavedPhrase[]) {
    current.current = next;
    setSaved(next);
    writes.current = writes.current.then(() => storage.setItem('verse:phrases:v1', JSON.stringify(next))).catch(() => {
      setStorageError('Changes could not be saved on this device. They may be lost when you close the app.');
    });
  }

  // Persist from user actions only: a failed read must never overwrite stored data.
  function toggle(phrase: SavedPhrase) {
    if (!ready || storageError) return;
    const key = phraseKey(phrase);
    const next = current.current.some(p => phraseKey(p) === key)
      ? current.current.filter(p => phraseKey(p) !== key)
      : [phrase, ...current.current];
    persist(next);
  }

  return { saved, ready, toggle, storageError, removeTrack: (id: string) => { if (ready && !storageError) persist(current.current.filter(p => p.trackId !== id)); }, isSaved: (phrase: SavedPhrase) => saved.some(p => phraseKey(p) === phraseKey(phrase)) };
}
