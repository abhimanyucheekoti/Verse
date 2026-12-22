import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

async function compiled(path, replacements = {}) {
  const source = await readFile(new URL(path, import.meta.url), 'utf8');
  let output = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext } }).outputText;
  for (const [specifier, url] of Object.entries(replacements)) output = output.replaceAll(`'${specifier}'`, JSON.stringify(url));
  return `data:text/javascript;base64,${Buffer.from(output).toString('base64')}`;
}
const catalog = await compiled('../src/catalog.ts');
const { createMlKitTranslationClient } = await import(await compiled('../src/mlKitTranslation.ts', { './catalog': catalog }));
const request = { source: 'en', target: 'de', lines: ['The night is quiet', 'We walk together', 'The night is quiet'] };
const translated = ['Die Nacht ist ruhig', 'Wir gehen zusammen', 'Die Nacht ist ruhig'];
function module(overrides = {}) {
  return {
    getSupportedLanguages: async () => ['en', 'hi', 'ta', 'te', 'de', 'ru', 'ja', 'ko', 'fr'],
    translate: async () => translated,
    cancel: async () => {},
    ...overrides,
  };
}

test('ML Kit discovers actual SDK languages without downloading models or calling HTTP', async () => {
  const client = createMlKitTranslationClient(module({ translate() { assert.fail('No download/translation during discovery'); } }));
  assert.equal(client.configured, true);
  assert.equal(client.onDevice, true);
  const supported = await client.languages();
  assert.deepEqual(supported.map(item => item.code).sort(), ['de', 'en', 'hi', 'ja', 'ko', 'ru', 'ta', 'te']);
  assert.ok(supported.find(item => item.code === 'te').targets.includes('ta'));
  assert.ok(supported.every(item => !item.targets.includes(item.code)));
  const limited = await createMlKitTranslationClient(module({ getSupportedLanguages: async () => ['en', 'de'] })).languages();
  assert.deepEqual(limited, [{ code: 'en', name: 'English', targets: ['de'] }, { code: 'de', name: 'German', targets: ['en'] }]);
});

test('native translation preserves duplicate lines and order and sends only text and language codes', async () => {
  const calls = [];
  const client = createMlKitTranslationClient(module({ translate: async (...args) => { calls.push(args); return translated; } }));
  assert.deepEqual(await client.translate(request), translated);
  assert.equal(calls.length, 1);
  assert.equal(typeof calls[0][0], 'string');
  assert.deepEqual(calls[0].slice(1), ['en', 'de', request.lines]);
});

test('missing native module fails clearly without falling back to a remote service', async () => {
  const client = createMlKitTranslationClient(null);
  assert.equal(client.configured, false);
  await assert.rejects(client.languages(), /Install the Verse test APK/);
  await assert.rejects(client.translate(request), /Expo Go/);
});

test('invalid or excessive native input is rejected before a model download', async () => {
  const client = createMlKitTranslationClient(module({ translate() { assert.fail('Invalid input reached native'); } }));
  for (const invalid of [
    { ...request, source: 'xx' }, { ...request, target: 'en' }, { ...request, lines: [] },
    { ...request, lines: ['a'.repeat(2001)] }, { ...request, lines: Array(2001).fill('a') },
    { ...request, lines: Array(501).fill('a'.repeat(2000)) }, { ...request, lines: [null] },
  ]) await assert.rejects(client.translate(invalid), /valid lyrics/);
});

test('pre-cancelled requests never reach ML Kit', async () => {
  const controller = new AbortController(); controller.abort();
  const client = createMlKitTranslationClient(module({
    translate() { assert.fail('Cancelled translation reached native'); },
    getSupportedLanguages() { assert.fail('Cancelled discovery reached native'); },
  }));
  await assert.rejects(client.translate(request, controller.signal), /cancelled/);
  await assert.rejects(client.languages(controller.signal), /cancelled/);
});

test('cancelling stops the native request and ignores a late result', async () => {
  let complete, nativeId;
  const cancelled = [];
  const client = createMlKitTranslationClient(module({
    translate: (id) => { nativeId = id; return new Promise(resolve => { complete = resolve; }); },
    cancel: async id => { cancelled.push(id); },
  }));
  const controller = new AbortController();
  const result = client.translate(request, controller.signal);
  controller.abort();
  await assert.rejects(result, /Translation cancelled/);
  assert.deepEqual(cancelled, [nativeId]);
  complete(translated);
  await Promise.resolve();
});

test('malformed native results never become saved lyric translations', async () => {
  for (const response of [null, ['too few'], ['', 'valid', 'valid'], [22, 'valid', 'valid'], ['a'.repeat(8001), 'valid', 'valid']]) {
    const client = createMlKitTranslationClient(module({ translate: async () => response }));
    await assert.rejects(client.translate(request), /did not match your lyrics/);
  }
});

test('model download failures are surfaced and the next request can retry', async () => {
  let calls = 0;
  const client = createMlKitTranslationClient(module({ translate: async () => {
    if (++calls === 1) throw new Error('Connect to Wi-Fi and retry.');
    return translated;
  } }));
  await assert.rejects(client.translate(request), /Wi-Fi/);
  assert.deepEqual(await client.translate(request), translated);
});

test('native requests have distinct IDs for cancellation isolation', async () => {
  const ids = [];
  const client = createMlKitTranslationClient(module({ translate: async id => { ids.push(id); return translated; } }));
  await Promise.all([client.translate(request), client.translate(request)]);
  assert.equal(new Set(ids).size, 2);
});
