import { useEffect, useRef, useState } from 'react';
import type { Language, Track } from './catalog';
import { makeImportedTrack, validateAudio, type AudioAttachment, type ImportDraft, type ImportRepository } from './imports';
import type { TranslationPatch } from './translation';

export function useImports(repository: ImportRepository) {
  const [items, setItems] = useState<Track[]>([]);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  const pending = useRef(0);
  useEffect(() => {
    let mounted = true;
    repository.list().then(list => { if (mounted) setItems(list); }).catch(() => {
      if (mounted) setError('Your local music library could not be opened. Imports are unavailable; reopen the app to retry.');
    }).finally(() => { if (mounted) setReady(true); });
    return () => { mounted = false; repository.release?.(); };
  }, [repository]);

  function mutate<T>(action: () => Promise<T>): Promise<T> {
    if (!ready || error) return Promise.reject(new Error('The local music library is unavailable.'));
    pending.current++; setBusy(true);
    const result = queue.current.then(action);
    queue.current = result.catch(() => {});
    return result.finally(() => { pending.current--; setBusy(pending.current > 0); });
  }
  async function add(draft: ImportDraft, audio: AudioAttachment): Promise<Track> {
    validateAudio(audio);
    const track = makeImportedTrack(draft, `local-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`);
    return mutate(async () => {
      const saved = await repository.add(track, audio);
      setItems(previous => [saved, ...previous]); return saved;
    });
  }
  async function remove(track: Track) {
    return mutate(async () => { await repository.remove(track); setItems(previous => previous.filter(t => t.id !== track.id)); });
  }
  async function saveTranslations(trackId: string, target: Language, patch: TranslationPatch[]) {
    return mutate(async () => {
      const updated = await repository.saveTranslations(trackId, target, patch);
      setItems(previous => previous.map(track => track.id === trackId ? updated : track)); return updated;
    });
  }
  return { items, ready, busy, error, add, remove, saveTranslations };
}
