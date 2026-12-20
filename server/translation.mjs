export const SUPPORTED_LANGUAGES = new Set(['en', 'hi', 'te', 'ta', 'de', 'ru', 'ja', 'ko']);
export class ServiceError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function validateRequest(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !SUPPORTED_LANGUAGES.has(value.source) || !SUPPORTED_LANGUAGES.has(value.target) || value.source === value.target || !Array.isArray(value.lines) || value.lines.length < 1 || value.lines.length > 2000 || value.lines.some(line => typeof line !== 'string' || line.length > 2000 || line.includes('\0'))) throw new ServiceError(400, 'Invalid translation request.');
  if (value.lines.reduce((sum, line) => sum + [...line].length, 0) > 25_000) throw new ServiceError(413, 'Translate fewer lyric lines at once.');
  // Only these three fields are forwarded. Audio, paths, titles, timestamps, and
  // unrecognized fields never reach the provider.
  return { source: value.source, target: value.target, lines: value.lines };
}
export function translationBatches(lines) {
  const batches = []; let batch = [], characters = 0;
  for (const line of lines) {
    const size = [...line].length;
    if (batch.length && (batch.length === 128 || characters + size > 4500)) { batches.push(batch); batch = []; characters = 0; }
    batch.push(line); characters += size;
  }
  if (batch.length) batches.push(batch);
  return batches;
}
function engineUrl(baseUrl) {
  try {
    const url = new URL(baseUrl);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error();
    return url.href.replace(/\/$/, '');
  } catch { throw new Error('LIBRETRANSLATE_URL must be an HTTP(S) URL without credentials, query, or fragment.'); }
}

export function createTranslator({ baseUrl = 'http://127.0.0.1:5000', reserve, fetchImpl = fetch, now = Date.now }) {
  const engine = engineUrl(baseUrl);
  let cached = null, expires = 0, pending = null;
  async function languages() {
    if (cached && now() < expires) return cached;
    if (!pending) pending = (async () => {
      let response, values;
      try {
        response = await fetchImpl(`${engine}/languages`, { signal: AbortSignal.timeout(10_000), redirect: 'error' });
        if (!response.ok) throw new Error();
        values = await response.json();
      } catch { throw new ServiceError(503, 'Translation models are unavailable or still loading.'); }
      if (!Array.isArray(values) || !values.length || values.some(entry => typeof entry?.code !== 'string' || typeof entry.name !== 'string' || !Array.isArray(entry.targets) || entry.targets.some(code => typeof code !== 'string'))) throw new ServiceError(503, 'Translation model information is invalid.');
      const filtered = values.filter(entry => SUPPORTED_LANGUAGES.has(entry.code)).map(entry => ({ code: entry.code, name: entry.name.slice(0, 100), targets: [...new Set(entry.targets.filter(code => SUPPORTED_LANGUAGES.has(code) && code !== entry.code))] }));
      if (!filtered.length || new Set(filtered.map(entry => entry.code)).size !== filtered.length) throw new ServiceError(503, 'No compatible translation models are installed.');
      cached = filtered; expires = now() + 60_000;
      return filtered;
    })().finally(() => { pending = null; });
    return pending;
  }
  async function translate(value, signal) {
    const request = validateRequest(value);
    if (signal?.aborted) throw new ServiceError(499, 'Translation cancelled.');
    const available = await languages();
    if (!available.find(language => language.code === request.source)?.targets.includes(request.target)) throw new ServiceError(422, 'This language pair is not installed on the translation server.');
    if (signal?.aborted) throw new ServiceError(499, 'Translation cancelled.');
    const unique = [...new Set(request.lines.filter(line => line.trim()))];
    await reserve(unique.reduce((sum, line) => sum + [...line].length, 0));
    const translated = new Map();
    for (const batch of translationBatches(unique)) {
      let response;
      try {
        response = await fetchImpl(`${engine}/translate`, {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ q: batch, source: request.source, target: request.target, format: 'text' }),
          signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(60_000)]) : AbortSignal.timeout(60_000),
          redirect: 'error',
        });
      } catch { throw new ServiceError(signal?.aborted ? 499 : 502, 'The translation engine could not be reached.'); }
      if (!response.ok) throw new ServiceError(response.status === 429 ? 429 : response.status === 400 ? 422 : 502, 'The translation engine could not translate this language pair.');
      let data;
      try { data = await response.json(); } catch { throw new ServiceError(502, 'Invalid translation engine response.'); }
      const values = typeof data?.translatedText === 'string' && batch.length === 1 ? [data.translatedText] : data?.translatedText;
      if (!Array.isArray(values) || values.length !== batch.length || values.some(text => typeof text !== 'string' || !text.trim() || text.length > 8000)) throw new ServiceError(502, 'The translation engine returned incomplete lyrics.');
      // LibreTranslate text responses are plain text, not HTML-escaped strings.
      values.forEach((text, i) => translated.set(batch[i], text));
    }
    return { source: request.source, target: request.target, translations: request.lines.map(line => line.trim() ? translated.get(line) : ''), provider: 'libretranslate' };
  }
  translate.languages = languages;
  return translate;
}
