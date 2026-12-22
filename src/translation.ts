import { languageCodes, trackLines, type Language, type Track } from './catalog';

export type TranslationPatch = { line: number; original: string; translated: string };
export type TranslationRequest = { source: Language; target: Language; lines: string[] };
export type LanguageCapability = { code: Language; name: string; targets: Language[] };
export type TranslationClient = {
  configured: boolean;
  onDevice?: boolean;
  translate(request: TranslationRequest, signal?: AbortSignal): Promise<string[]>;
  languages(signal?: AbortSignal): Promise<LanguageCapability[]>;
};

export function supportsTranslation(capabilities: LanguageCapability[], source: Language, target: Language): boolean {
  return capabilities.some(language => language.code === source && language.targets.includes(target));
}

export function applyTranslationPatch(track: Track, target: Language, patch: TranslationPatch[]): Track {
  if (!track.imported || !track.lines || !languageCodes.includes(target) || target === track.language) throw new Error('This song cannot receive that translation.');
  const seen = new Set<number>();
  for (const entry of patch) {
    if (!Number.isInteger(entry.line) || seen.has(entry.line) || !track.lines[entry.line] || track.lines[entry.line].text !== entry.original || typeof entry.translated !== 'string' || !entry.translated.trim() || entry.translated.length > 8000) throw new Error('The translation does not match the original lyrics. Please retry.');
    seen.add(entry.line);
  }
  const updates = new Map(patch.map(entry => [entry.line, entry.translated]));
  return { ...track, lines: track.lines.map((line, i) => updates.has(i) ? { ...line, translations: { ...line.translations, [target]: updates.get(i)! } } : line) };
}

export function missingTranslationLines(track: Track, target: Language, line?: number): number[] {
  if (!track.imported || target === track.language) return [];
  return trackLines(track).flatMap((entry, i) => (line === undefined || line === i) && entry.text.trim() && entry.translations[target] === undefined ? [i] : []);
}

export function createTranslationClient({ baseUrl, fetchImpl = fetch, allowInsecureLocal = false }: {
  baseUrl: string; fetchImpl?: typeof fetch; allowInsecureLocal?: boolean;
}): TranslationClient {
  let endpoint = '';
  try {
    const url = new URL(baseUrl);
    const local = ['localhost', '127.0.0.1', '[::1]', '10.0.2.2'].includes(url.hostname) || /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(url.hostname);
    if ((url.protocol === 'https:' || allowInsecureLocal && local && url.protocol === 'http:') && !url.username && !url.password && !url.search && !url.hash) endpoint = `${url.href.replace(/\/$/, '')}/v1/translate`;
  } catch { /* An unconfigured build stays usable for offline and supplied translations. */ }
  return {
    configured: !!endpoint,
    async languages(signal) {
      if (!endpoint) throw new Error('Online translation is unavailable in this build.');
      const controller = new AbortController();
      const abort = () => controller.abort();
      if (signal?.aborted) controller.abort(); else signal?.addEventListener('abort', abort, { once: true });
      const timer = setTimeout(() => controller.abort(), 15_000);
      try {
        const response = await fetchImpl(endpoint.replace(/\/translate$/, '/languages'), { signal: controller.signal });
        if (!response.ok) throw new Error('Translation models are unavailable or still loading. Try again later.');
        const data = await response.json() as { provider?: unknown; languages?: unknown };
        if (data?.provider !== 'libretranslate' || !Array.isArray(data.languages) || !data.languages.length || data.languages.length > languageCodes.length) throw new Error('The server returned invalid language availability.');
        const seen = new Set<string>();
        for (const item of data.languages) {
          if (!item || !languageCodes.includes(item.code) || seen.has(item.code) || typeof item.name !== 'string' || !Array.isArray(item.targets) || item.targets.some((code: unknown) => !languageCodes.includes(code as Language))) throw new Error('The server returned invalid language availability.');
          seen.add(item.code);
        }
        return data.languages as LanguageCapability[];
      } catch (error) {
        if (controller.signal.aborted) throw new Error('Checking translation models was cancelled or timed out.');
        if (error instanceof TypeError) throw new Error('Could not reach the translation server. Check your connection.');
        throw error;
      } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
    },
    async translate(request, signal) {
      if (!endpoint) throw new Error('Online translation is unavailable in this build. Your lyrics remain on your device.');
      if (!languageCodes.includes(request.source) || !languageCodes.includes(request.target) || request.source === request.target || !request.lines.length || request.lines.some(line => typeof line !== 'string' || line.length > 2000)) throw new Error('Choose different supported source and translation languages.');
      const controller = new AbortController();
      const abort = () => controller.abort();
      if (signal?.aborted) controller.abort(); else signal?.addEventListener('abort', abort, { once: true });
      const timer = setTimeout(() => controller.abort(), 180_000);
      try {
        const response = await fetchImpl(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(request), signal: controller.signal });
        if (!response.ok) {
          const messages: Record<number, string> = {
            400: 'These lyrics could not be translated. Check the source language and try a single line.',
            413: 'These lyrics are too long to translate at once. Long-press individual lines instead.',
            422: 'This language pair is not installed on the translation server. Supplied translations still work.',
            429: 'The translation limit has been reached. Try again later.',
            502: 'The translation provider is unavailable. Try again shortly.',
            503: 'Online translation is temporarily unavailable. Try again later.',
          };
          throw new Error(messages[response.status] ?? 'Online translation failed. Please try again.');
        }
        const data: unknown = await response.json();
        if (!data || typeof data !== 'object') throw new Error('The translation service returned an invalid response.');
        const result = data as { source?: unknown; target?: unknown; translations?: unknown; provider?: unknown };
        if (result.source !== request.source || result.target !== request.target || result.provider !== 'libretranslate' || !Array.isArray(result.translations) || result.translations.length !== request.lines.length || result.translations.some((value, i) => typeof value !== 'string' || value.length > 8000 || (request.lines[i].trim() && !value.trim()))) throw new Error('The translation response did not match your lyrics. Please retry.');
        return result.translations as string[];
      } catch (error) {
        if (signal?.aborted) throw new Error('Translation cancelled.');
        if (controller.signal.aborted) throw new Error('Translation timed out. Please try again.');
        if (error instanceof TypeError) throw new Error('Could not reach online translation. Check your internet connection and try again.');
        throw error;
      } finally { clearTimeout(timer); signal?.removeEventListener('abort', abort); }
    },
  };
}
