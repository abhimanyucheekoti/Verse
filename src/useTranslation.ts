import { useEffect, useRef, useState } from 'react';
import { trackLines, type Language, type Track } from './catalog';
import { missingTranslationLines, supportsTranslation, type LanguageCapability, type TranslationClient, type TranslationPatch } from './translation';

type Scope = { line?: number };
export function useTranslation({ track, target, full, selectedLine, visible, client, save, update }: {
  track: Track; target: Language; full: boolean; selectedLine: number | null; visible: boolean;
  client: TranslationClient;
  save: (id: string, target: Language, patch: TranslationPatch[]) => Promise<Track>;
  update: (track: Track) => void;
}) {
  const [allowed, setAllowed] = useState(false);
  const [consent, setConsent] = useState<Scope | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [capabilities, setCapabilities] = useState<LanguageCapability[] | null>(null);
  const [checking, setChecking] = useState(false);
  const [capabilityError, setCapabilityError] = useState('');
  const capabilitySequence = useRef(0);
  const controller = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const asked = useRef(new Set<string>());
  const latest = useRef({ track, target, save, update }); latest.current = { track, target, save, update };
  const pairAvailable = capabilities === null ? null : supportsTranslation(capabilities, track.language, target);

  useEffect(() => {
    if (!client.configured) return;
    const sequence = ++capabilitySequence.current;
    const aborter = new AbortController(); setChecking(true);
    client.languages(aborter.signal).then(value => {
      if (sequence === capabilitySequence.current) setCapabilities(value);
    }).catch(e => {
      if (!aborter.signal.aborted && sequence === capabilitySequence.current) setCapabilityError(e instanceof Error ? e.message : 'Translation models are unavailable.');
    }).finally(() => { if (!aborter.signal.aborted && sequence === capabilitySequence.current) setChecking(false); });
    return () => { capabilitySequence.current++; aborter.abort(); };
  }, [client]);

  useEffect(() => {
    generation.current++; controller.current?.abort(); controller.current = null;
    setBusy(false); setError(''); setConsent(null);
    return () => { generation.current++; controller.current?.abort(); controller.current = null; };
  }, [track.id, target]);

  async function perform(scope: Scope) {
    if (controller.current) return;
    const snapshot = latest.current;
    const indices = missingTranslationLines(snapshot.track, snapshot.target, scope.line);
    if (!indices.length) return;
    const sequence = ++generation.current;
    const aborter = new AbortController(); controller.current = aborter;
    setBusy(true); setError('');
    try {
      const lines = trackLines(snapshot.track);
      const values = await client.translate({ source: snapshot.track.language, target: snapshot.target, lines: indices.map(i => lines[i].text) }, aborter.signal);
      if (aborter.signal.aborted || generation.current !== sequence) return;
      const updated = await snapshot.save(snapshot.track.id, snapshot.target, indices.map((line, i) => ({ line, original: lines[line].text, translated: values[i] })));
      if (!aborter.signal.aborted && generation.current === sequence) latest.current.update(updated);
    } catch (e) {
      if (!aborter.signal.aborted && generation.current === sequence) setError(e instanceof Error ? e.message : 'Translation failed. Please try again.');
    } finally {
      if (controller.current === aborter) { controller.current = null; setBusy(false); }
    }
  }

  async function request(scope: Scope = {}) {
    if (!missingTranslationLines(latest.current.track, latest.current.target, scope.line).length || controller.current) return;
    setError('');
    if (!client.configured) { setError(client.onDevice ? 'ML Kit is missing from this build. Install the Verse test APK instead of Expo Go.' : 'Online translation is unavailable in this build. Your lyrics remain on your device.'); return; }
    const snapshot = latest.current;
    const sequence = generation.current;
    const modelSequence = ++capabilitySequence.current;
    setChecking(true); setCapabilityError('');
    try {
      const installed = await client.languages();
      if (modelSequence !== capabilitySequence.current) return;
      setCapabilities(installed);
      if (generation.current !== sequence || latest.current.track.id !== snapshot.track.id || latest.current.target !== snapshot.target) return;
      if (!supportsTranslation(installed, snapshot.track.language, snapshot.target)) { setError(client.onDevice ? 'ML Kit does not support this language pair. You can supply a translation manually.' : 'Online models for this language pair are not installed. You can supply a translation manually.'); return; }
    } catch (e) { if (modelSequence === capabilitySequence.current) setCapabilityError(e instanceof Error ? e.message : 'Translation models are unavailable.'); return; }
    finally { if (modelSequence === capabilitySequence.current) setChecking(false); }
    if (!allowed) { asked.current.add(`${latest.current.track.id}:${latest.current.target}`); setConsent(scope); }
    else void perform(scope);
  }

  useEffect(() => {
    if (!visible || busy || error || checking || !client.configured || pairAvailable !== true) return;
    if (!allowed) {
      const key = `${track.id}:${target}`;
      if (full && missingTranslationLines(track, target).length && !asked.current.has(key)) { asked.current.add(key); setConsent({}); }
      return;
    }
    if (full) void perform({});
    else if (selectedLine !== null) void perform({ line: selectedLine });
  }, [track, target, full, selectedLine, visible, allowed, busy, error, checking, pairAvailable, client]);

  function revoke() {
    asked.current.add(`${latest.current.track.id}:${latest.current.target}`);
    generation.current++; controller.current?.abort(); controller.current = null;
    setBusy(false); setAllowed(false); setConsent(null); setError('');
  }
  return {
    busy, checking, pairAvailable, capabilities, error: error || capabilityError, allowed, consent, configured: client.configured, request,
    grant() { const scope = consent; setConsent(null); setAllowed(true); if (scope) void perform(scope); },
    decline() { setConsent(null); }, revoke,
    cancel() { generation.current++; controller.current?.abort(); controller.current = null; setBusy(false); setError('Translation cancelled. Tap Translate to retry.'); },
  };
}
