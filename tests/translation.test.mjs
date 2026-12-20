import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { EventEmitter } from 'node:events';
import { Readable } from 'node:stream';
import ts from 'typescript';
import { createTranslator, ServiceError, validateRequest, translationBatches } from '../server/translation.mjs';
import { createQuotaLedger, createRateLimiter } from '../server/quota.mjs';
import { createHandler } from '../server/http.mjs';

async function compiled(path, replacements = {}) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  let output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  for (const [specifier, url] of Object.entries(replacements)) output = output.replaceAll(`'${specifier}'`, JSON.stringify(url));
  return `data:text/javascript;base64,${Buffer.from(output).toString('base64')}`;
}
const catalogUrl = await compiled('../src/catalog.ts');
const translationUrl = await compiled('../src/translation.ts', { './catalog': catalogUrl });
const importsUrl = await compiled('../src/imports.ts', { './catalog': catalogUrl });
const { createTranslationClient, applyTranslationPatch, missingTranslationLines, supportsTranslation } = await import(translationUrl);
const { makeImportedTrack } = await import(importsUrl);
const { trackTranslation } = await import(catalogUrl);
const draft = { title: 'Original recording', language: 'en', target: 'de', lyrics: '[00:02]The night is quiet\n[00:12]We walk together', translation: '' };
const track = { ...makeImportedTrack(draft, 'local-online-test'), audioUri: 'file:///local/audio.wav' };
const request = { source: 'en', target: 'de', lines: ['The night is quiet', 'We walk together'] };

async function invoke(handler, body = request, { origin, method = 'POST', url = '/v1/translate', headers = {}, ip = '127.0.0.1' } = {}) {
  const incoming = Readable.from([Buffer.from(typeof body === 'string' ? body : JSON.stringify(body))]);
  incoming.headers = { 'content-type': 'application/json', ...(origin ? { origin } : {}), ...headers };
  incoming.method = method; incoming.url = url; incoming.socket = { remoteAddress: ip };
  const response = new EventEmitter();
  response.headers = {}; response.destroyed = false; response.writableEnded = false;
  response.setHeader = (key, value) => { response.headers[key] = value; };
  response.writeHead = (status, value) => { response.status = status; Object.assign(response.headers, value); };
  response.end = value => { response.body = value; response.writableEnded = true; };
  await handler(incoming, response); return response;
}

const installed = ['en', 'hi', 'de', 'ru', 'ja', 'ko'].map(code => ({ code, name: code, targets: ['en', 'hi', 'de', 'ru', 'ja', 'ko'].filter(target => target !== code) }));
function engineFetch(translate, capabilities = installed) {
  return async (url, init) => url.endsWith('/languages') ? Response.json(capabilities) : translate(url, init);
}

test('keyless client → HTTP handler → local engine → cache preserves lyric order and timestamps', async () => {
  let engineBody, engineHeaders, reserved = 0;
  const translate = createTranslator({ reserve: async n => { reserved += n; }, fetchImpl: engineFetch(async (url, init) => {
    assert.equal(url, 'http://127.0.0.1:5000/translate');
    engineHeaders = init.headers; engineBody = JSON.parse(init.body);
    return Response.json({ translatedText: engineBody.q.map(text => `Deutsch: ${text}`) });
  }) });
  const handler = createHandler({ translate, getLanguages: translate.languages, checkRate: () => {} });
  const client = createTranslationClient({ baseUrl: 'https://api.verse.test', fetchImpl: async (url, init = {}) => {
    const path = new URL(url).pathname;
    const response = await invoke(handler, init.body ?? '', { method: init.method ?? 'GET', url: path });
    return new Response(response.body, { status: response.status });
  } });
  const capabilities = await client.languages();
  assert.equal(supportsTranslation(capabilities, 'en', 'de'), true);
  assert.equal(supportsTranslation(capabilities, 'en', 'te'), false);
  const values = await client.translate(request);
  const updated = applyTranslationPatch(track, 'de', values.map((translated, line) => ({ translated, line, original: track.lines[line].text })));
  assert.deepEqual(updated.lines.map(line => line.start), [2, 12]);
  assert.equal(trackTranslation(updated, 1, 'de'), 'Deutsch: We walk together');
  assert.deepEqual(missingTranslationLines(updated, 'de'), []);
  assert.equal(updated.audioUri, track.audioUri);
  assert.deepEqual(engineHeaders, { 'Content-Type': 'application/json' });
  assert.deepEqual(Object.keys(engineBody).sort(), ['format', 'q', 'source', 'target']);
  assert.equal(reserved, request.lines.join('').length);
});

test('patches preserve supplied translations and other languages without mutating the original', () => {
  const first = applyTranslationPatch(track, 'hi', [{ line: 0, original: track.lines[0].text, translated: 'रात शांत है' }]);
  const next = applyTranslationPatch(first, 'de', [{ line: 1, original: track.lines[1].text, translated: 'Wir gehen zusammen' }]);
  assert.equal(trackTranslation(next, 0, 'hi'), 'रात शांत है');
  assert.deepEqual(missingTranslationLines(next, 'de'), [0]);
  assert.deepEqual(missingTranslationLines(next, 'de', 1), []);
  assert.equal(trackTranslation(track, 0, 'hi'), undefined);
});

test('patches reject mismatched originals, unknown indices, duplicates, and empty translations', () => {
  for (const patch of [[{ line: 5, original: 'bad', translated: 'bad' }], [{ line: 0, original: 'changed', translated: 'bad' }], [{ line: 0, original: track.lines[0].text, translated: '' }], [0, 0].map(line => ({ line, original: track.lines[line].text, translated: 'text' }))]) assert.throws(() => applyTranslationPatch(track, 'de', patch));
  assert.throws(() => applyTranslationPatch(track, 'en', []));
});

test('backend deduplicates repeated choruses and keeps instrumental gaps in place', async () => {
  let body, reserved;
  const translate = createTranslator({ reserve: async n => { reserved = n; }, fetchImpl: engineFetch(async (_, init) => {
    body = JSON.parse(init.body); return Response.json({ translatedText: body.q.map(text => `${text}!`) });
  }) });
  const result = await translate({ source: 'en', target: 'de', lines: ['chorus', '', 'chorus', 'verse'] });
  assert.deepEqual(body.q, ['chorus', 'verse']);
  assert.deepEqual(result.translations, ['chorus!', '', 'chorus!', 'verse!']);
  assert.equal(reserved, 11);
});

test('engine batches respect both segment and Unicode character limits', () => {
  for (const lines of [Array(300).fill('short'), Array(10).fill('界'.repeat(2000)), Array(8).fill('🎵'.repeat(800))]) {
    const batches = translationBatches(lines);
    assert.equal(batches.flat().length, lines.length);
    for (const batch of batches) { assert.ok(batch.length <= 128); assert.ok(batch.reduce((n, line) => n + [...line].length, 0) <= 4500); }
  }
});

test('only valid, bounded, supported translation requests reach the engine', () => {
  for (const bad of [null, {}, { ...request, source: 'xx' }, { ...request, target: 'en' }, { ...request, lines: [] }, { ...request, lines: [12] }, { ...request, lines: ['x'.repeat(2001)] }, { ...request, lines: ['bad\0text'] }]) assert.throws(() => validateRequest(bad), error => error.status === 400);
  assert.throws(() => validateRequest({ ...request, lines: Array(30).fill('a'.repeat(1000)) }), error => error.status === 413);
  assert.deepEqual(Object.keys(validateRequest({ ...request, audio: 'must not forward', title: 'must not forward' })).sort(), ['lines', 'source', 'target']);
});

test('LibreTranslate plain text preserves literal entities and markup as text', async () => {
  const literal = '<script>literal text</script> &amp;';
  const translate = createTranslator({ reserve: async () => {}, fetchImpl: engineFetch(async () => Response.json({ translatedText: literal })) });
  const result = await translate({ source: 'en', target: 'de', lines: ['One'] });
  assert.deepEqual(result.translations, [literal]);
});

test('missing models fail before lyric transmission or usage reservation', async () => {
  let sent = false, reserved = false;
  const translate = createTranslator({ reserve: async () => { reserved = true; }, fetchImpl: engineFetch(async () => { sent = true; }, []) });
  await assert.rejects(translate(request), error => error.status === 503);
  assert.equal(sent, false); assert.equal(reserved, false);
});

test('engine failures are sanitized and incomplete results are rejected', async () => {
  for (const engine of [async () => { throw new Error('raw private lyric text'); }, async () => new Response('raw private lyric text', { status: 403 }), async () => Response.json({ translatedText: [] })]) {
    const translate = createTranslator({ reserve: async () => {}, fetchImpl: engineFetch(engine) });
    await assert.rejects(translate(request), error => error instanceof ServiceError && !error.message.includes('raw private lyric text'));
  }
});

test('uninstalled Tamil and Telugu pairs are rejected before sending lyric text to the engine', async () => {
  let translated = 0, reserved = 0;
  const translate = createTranslator({ reserve: async n => { reserved += n; }, fetchImpl: engineFetch(async () => { translated++; }) });
  for (const target of ['ta', 'te']) await assert.rejects(translate({ ...request, target }), error => error.status === 422);
  assert.equal(translated, 0); assert.equal(reserved, 0);
});

test('additional installed language models become available without hard-coded pair assumptions', async () => {
  const capabilities = [...installed.map(language => ({ ...language, targets: language.code === 'en' ? [...language.targets, 'ta'] : language.targets })), { code: 'ta', name: 'Tamil', targets: ['en'] }];
  const translate = createTranslator({ reserve: async () => {}, fetchImpl: engineFetch(async () => Response.json({ translatedText: ['மொழிபெயர்ப்பு', 'மொழிபெயர்ப்பு'] }), capabilities) });
  assert.deepEqual((await translate({ ...request, target: 'ta' })).translations, ['மொழிபெயர்ப்பு', 'மொழிபெயர்ப்பு']);
});

test('installed-language discovery is cached and refreshed after expiry', async () => {
  let calls = 0, time = 0;
  const translate = createTranslator({ reserve: async () => {}, now: () => time, fetchImpl: async () => { calls++; return Response.json(installed); } });
  await Promise.all([translate.languages(), translate.languages()]); assert.equal(calls, 1);
  await translate.languages(); assert.equal(calls, 1);
  time = 60_001; await translate.languages(); assert.equal(calls, 2);
});

test('malformed model metadata is rejected, and unsupported app languages are filtered', async () => {
  for (const capabilities of [[{ code: 'en', name: 'English' }], [{ code: 'en', name: 'English', targets: [1] }], [...installed, installed[0]]]) {
    const translate = createTranslator({ reserve: async () => {}, fetchImpl: async () => Response.json(capabilities) });
    await assert.rejects(translate.languages(), error => error.status === 503);
  }
  const translate = createTranslator({ reserve: async () => {}, fetchImpl: async () => Response.json([...installed, { code: 'es', name: 'Spanish', targets: ['en'] }]) });
  assert.equal((await translate.languages()).some(language => language.code === 'es'), false);
});

test('the engine address never accepts embedded credentials or query keys', () => {
  for (const baseUrl of ['file:///private/file', 'https://name:secret@example.com', 'http://host?api_key=bad']) assert.throws(() => createTranslator({ baseUrl, reserve: async () => {} }));
});

test('client requires HTTPS outside explicit local development', () => {
  assert.equal(createTranslationClient({ baseUrl: 'http://public.example' }).configured, false);
  assert.equal(createTranslationClient({ baseUrl: 'http://127.0.0.1:8080' }).configured, false);
  assert.equal(createTranslationClient({ baseUrl: 'http://127.0.0.1:8080', allowInsecureLocal: true }).configured, true);
  assert.equal(createTranslationClient({ baseUrl: 'https://user:password@example.com' }).configured, false);
  assert.equal(createTranslationClient({ baseUrl: 'https://api.example.com?key=bad' }).configured, false);
});

test('unconfigured clients make no requests; cancellation reaches fetch', async () => {
  let called = false;
  const missing = createTranslationClient({ baseUrl: '', fetchImpl: async () => { called = true; } });
  await assert.rejects(missing.translate(request), /unavailable in this build/); assert.equal(called, false);
  const aborter = new AbortController();
  const client = createTranslationClient({ baseUrl: 'https://api.example.com', fetchImpl: async (_, init) => {
    assert.ok(init.signal); aborter.abort(); throw new DOMException('Aborted', 'AbortError');
  } });
  await assert.rejects(client.translate(request, aborter.signal), /cancelled/);
});

test('client rejects wrong-language, missing-line, and empty provider results', async () => {
  for (const result of [{ source: 'en', target: 'hi', provider: 'libretranslate', translations: ['one', 'two'] }, { source: 'en', target: 'de', provider: 'libretranslate', translations: ['one'] }, { source: 'en', target: 'de', provider: 'libretranslate', translations: ['one', ''] }]) {
    const client = createTranslationClient({ baseUrl: 'https://api.example.com', fetchImpl: async () => Response.json(result) });
    await assert.rejects(client.translate(request), /did not match/);
  }
});

test('daily character quota is atomic, persists across restarts, and fails closed on corrupt storage', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'verse-quota-'));
  try {
    const file = join(dir, 'usage.json'); const now = () => new Date('2026-12-20T10:00:00Z');
    const reserve = createQuotaLedger({ file, dailyCharacters: 10, now });
    const results = await Promise.allSettled([reserve(6), reserve(6)]);
    assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
    const reopened = createQuotaLedger({ file, dailyCharacters: 10, now });
    await assert.rejects(reopened(5), error => error.status === 429); await reopened(4);
    assert.equal(JSON.parse(await readFile(file, 'utf8')).used, 10);
    await writeFile(file, '{broken'); await assert.rejects(reopened(1), error => error.status === 503);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('daily quota rolls over on the next UTC day', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'verse-quota-day-'));
  try {
    let day = '2026-12-20T10:00:00Z';
    const reserve = createQuotaLedger({ file: join(dir, 'usage.json'), dailyCharacters: 5, now: () => new Date(day) });
    await reserve(5); day = '2026-12-21T01:00:00Z'; await reserve(5);
  } finally { await rm(dir, { recursive: true, force: true }); }
});

test('HTTP rejects unapproved origins and unsupported bodies without translation', async () => {
  let calls = 0; const handler = createHandler({ translate: async () => { calls++; }, checkRate: () => {}, allowedOrigins: ['https://verse.example'] });
  assert.equal((await invoke(handler, request, { origin: 'https://other.example' })).status, 403);
  assert.equal((await invoke(handler, request, { headers: { 'content-type': 'multipart/form-data' } })).status, 415);
  assert.equal((await invoke(handler, request, { headers: { 'content-length': '999999' } })).status, 413);
  assert.equal((await invoke(handler, 'not json')).status, 400);
  assert.equal(calls, 0);
  const preflight = await invoke(handler, {}, { origin: 'https://verse.example', method: 'OPTIONS' });
  assert.equal(preflight.status, 204); assert.equal(preflight.headers['Access-Control-Allow-Origin'], 'https://verse.example');
});

test('rate limits use the connection address rather than untrusted forwarded headers', async () => {
  let now = 0; const checkRate = createRateLimiter({ maxRequests: 1, now: () => now });
  const handler = createHandler({ checkRate, translate: async () => ({ ok: true }) });
  assert.equal((await invoke(handler)).status, 200);
  assert.equal((await invoke(handler, request, { headers: { 'x-forwarded-for': 'different-client' } })).status, 429);
  now = 61_000; assert.equal((await invoke(handler)).status, 200);
});

test('concurrency is bounded before another provider request starts', async () => {
  let release, started;
  const waiting = new Promise(resolve => { release = resolve; });
  const entered = new Promise(resolve => { started = resolve; });
  const handler = createHandler({ checkRate: () => {}, maxConcurrent: 1, translate: async () => { started(); await waiting; return { ok: true }; } });
  const first = invoke(handler); await entered;
  assert.equal((await invoke(handler)).status, 429);
  release(); assert.equal((await first).status, 200);
});
