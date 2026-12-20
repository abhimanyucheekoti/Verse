import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import ts from 'typescript';

const source = await readFile(new URL('../src/catalog.ts', import.meta.url), 'utf8');
const { outputText } = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
const { lineAt, lineStart, formatTime, readSaved, tracks, verse, languageCodes, DURATION } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);

test('each translation maps to every timed line without missing strings', () => {
  for (const code of languageCodes) {
    assert.equal(verse[code].length, 8, code);
    assert.ok(verse[code].every(line => typeof line === 'string' && line.trim().length > 0), code);
  }
  assert.equal(DURATION, 8 * 6);
  assert.equal(new Set(tracks.map(t => t.id)).size, tracks.length);
});

test('lyric selection switches at boundaries and stays valid at playback end', () => {
  assert.equal(lineAt(0), 0);
  assert.equal(lineAt(5.999), 0);
  assert.equal(lineAt(6), 1);
  assert.equal(lineAt(41.999), 6);
  assert.equal(lineAt(42), 7);
  assert.equal(lineAt(48), 7);
  assert.equal(lineAt(-10), 0);
  assert.equal(lineAt(NaN), 0);
  assert.equal(lineAt(Infinity), 0);
});

test('line replay starts at the corresponding timestamp', () => {
  for (let i = 0; i < 8; i++) { assert.equal(lineStart(i), i * 6); assert.equal(lineAt(lineStart(i)), i); }
});

test('saved phrases preserve track, line, and translation language across reload', () => {
  const phrase = { trackId: 'sky-ja', line: 4, target: 'te' };
  assert.deepEqual(readSaved(JSON.stringify([phrase])), [phrase]);
});

test('untrusted saved data cannot introduce unknown tracks or invalid line indices', () => {
  const valid = { trackId: 'sky-ko', line: 7, target: 'ta' };
  const data = [null, {}, 'text', { ...valid, line: -1 }, { ...valid, line: 8 }, { ...valid, line: 2.5 }, { ...valid, trackId: 'missing' }, { ...valid, target: 'xx' }, { ...valid, target: 'ko' }, valid];
  assert.deepEqual(readSaved(JSON.stringify(data)), [valid]);
});

test('corrupt or non-array saved data recovers to an empty collection', () => {
  for (const raw of [null, '', '{bad json', '{}', 'true', 'null', '42']) assert.deepEqual(readSaved(raw), []);
});

test('duplicate saved phrases collapse while different targets stay separate', () => {
  const first = { trackId: 'sky-ru', line: 2, target: 'de' };
  const second = { ...first, target: 'hi' };
  assert.deepEqual(readSaved(JSON.stringify([first, first, second])), [first, second]);
});

test('timestamps never display NaN, negative values, or incorrect minute rollover', () => {
  assert.equal(formatTime(0), '0:00'); assert.equal(formatTime(48), '0:48');
  assert.equal(formatTime(61.8), '1:01'); assert.equal(formatTime(-1), '0:00');
  assert.equal(formatTime(NaN), '0:00');
});

const { activeTrackLine, trackLineStart, trackLineEnd, trackLines, trackTranslation, trackReading } = await import(`data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`);
const importSource = await readFile(new URL('../src/imports.ts', import.meta.url), 'utf8');
const compiledImports = ts.transpileModule(importSource, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText;
const catalogUrl = `data:text/javascript;base64,${Buffer.from(outputText).toString('base64')}`;
const importsUrl = `data:text/javascript;base64,${Buffer.from(compiledImports.replaceAll("'./catalog'", JSON.stringify(catalogUrl))).toString('base64')}`;
const { parseLyrics, makeImportedTrack, validImportedTrack, validateAudio, MAX_AUDIO_BYTES, MAX_LYRICS_BYTES } = await import(importsUrl);
const draft = { title: 'My recording', language: 'ja', target: 'en', lyrics: '[00:02.00]夜は静かだ\n[00:10.50]遠くで光が輝く', translation: 'The night is quiet\nA light shines far away' };
const imported = { ...makeImportedTrack(draft, 'local-unit-test'), audioUri: 'file:///private/song.mp3' };

test('plain text supports UTF-8 BOM, CRLF, multiple scripts, and blank separators without inventing timing', () => {
  assert.deepEqual(parseLyrics('\uFEFF夜は静かだ\r\n\r\nరాత్రి ప్రశాంతంగా ఉంది\r\n'), [{ text: '夜は静かだ', start: null }, { text: 'రాత్రి ప్రశాంతంగా ఉంది', start: null }]);
});

test('LRC parsing handles metadata, fractions, offsets, multiple timestamps, sorting, and instrumental gaps', () => {
  assert.deepEqual(parseLyrics('[ti:Original]\n[offset:500]\n[00:10.125][00:20.5]Repeat\n[00:01.1]Start\n[00:06.00]'), [
    { text: 'Start', start: 1.6 }, { text: '', start: 6.5 }, { text: 'Repeat', start: 10.625 }, { text: 'Repeat', start: 21 },
  ]);
});

test('malformed, mixed, duplicate, or negative timed lyrics are rejected', () => {
  for (const lyrics of ['[00:99]bad', '[00:01]one\nuntimed', '[00:01]one\n[00:01]two', '[offset:-5000]\n[00:01]one', '[00:01.1234]bad', '[00:01]']) {
    assert.throws(() => parseLyrics(lyrics), undefined, lyrics);
  }
});

test('lyrics reject empty, binary, corrupt UTF-8, excessive size, or excessive line counts', () => {
  for (const lyrics of ['', '  \n ', '[ar:Artist]', 'hello\0world', '\uFFFD', 'x'.repeat(MAX_LYRICS_BYTES + 1), Array(2001).fill('line').join('\n')]) assert.throws(() => parseLyrics(lyrics));
});

test('audio imports enforce allowed extensions, nonzero sizes, and the 100 MB limit', () => {
  for (const name of ['recording.mp3', 'recording.M4A', 'recording.wav']) assert.doesNotThrow(() => validateAudio({ name, size: 100 }));
  for (const file of [{ name: 'song.exe', size: 1 }, { name: 'song.mp3', size: 0 }, { name: 'song.wav', size: MAX_AUDIO_BYTES + 1 }, { name: 'song.m4a', size: NaN }]) assert.throws(() => validateAudio(file));
});

test('imported lyrics and provided translations remain aligned and never use demo text', () => {
  assert.equal(trackLines(imported).length, 2);
  assert.equal(trackTranslation(imported, 0, 'en'), 'The night is quiet');
  assert.equal(trackTranslation(imported, 1, 'en'), 'A light shines far away');
  assert.equal(trackTranslation(imported, 0, 'te'), undefined);
  assert.equal(trackReading(imported, 0), undefined);
  const withoutTranslation = makeImportedTrack({ ...draft, translation: '' }, 'local-no-translation');
  assert.equal(trackTranslation(withoutTranslation, 0, 'en'), undefined);
});

test('translation validation rejects mismatched counts, different timed boundaries, and identical languages', () => {
  assert.throws(() => makeImportedTrack({ ...draft, translation: 'One line' }, 'local-bad'));
  assert.throws(() => makeImportedTrack({ ...draft, translation: '[00:03]One\n[00:10.50]Two' }, 'local-bad'));
  assert.throws(() => makeImportedTrack({ ...draft, target: 'ja' }, 'local-bad'));
  assert.doesNotThrow(() => makeImportedTrack({ ...draft, translation: '[00:02]One\n[00:10.50]Two' }, 'local-valid'));
});

test('import titles, identifiers, and supported language codes are validated', () => {
  assert.throws(() => makeImportedTrack({ ...draft, title: ' ' }, 'local-bad'));
  assert.throws(() => makeImportedTrack(draft, '../escape'));
  assert.throws(() => makeImportedTrack({ ...draft, language: 'unknown' }, 'local-bad'));
});

test('imported line highlighting uses actual timestamps and remains empty before the first cue', () => {
  assert.equal(activeTrackLine(imported, 0), null);
  assert.equal(activeTrackLine(imported, 2), 0);
  assert.equal(activeTrackLine(imported, 10.499), 0);
  assert.equal(activeTrackLine(imported, 10.5), 1);
  assert.equal(trackLineStart(imported, 1), 10.5);
  assert.equal(trackLineEnd(imported, 0, 80), 10.5);
  assert.equal(trackLineEnd(imported, 1, 80), 80);
  assert.equal(trackLineEnd(imported, 1, 5), null);
});

test('plain-text imports never enable highlighting, seeking by line, or line replay', () => {
  const untimed = makeImportedTrack({ ...draft, lyrics: 'One\nTwo', translation: 'Uno\nDos' }, 'local-untimed');
  for (const time of [0, 12, 48, 999]) assert.equal(activeTrackLine(untimed, time), null);
  assert.equal(trackLineStart(untimed, 0), null);
  assert.equal(trackLineEnd(untimed, 0, 123), null);
});

test('validated imported metadata survives JSON roundtrip and rejects corrupted records', () => {
  assert.equal(validImportedTrack(JSON.parse(JSON.stringify(imported))), true);
  assert.equal(validImportedTrack({ ...imported, lines: [{ text: 'Bad', start: -1, translations: {} }] }), false);
  assert.equal(validImportedTrack({ ...imported, lines: [{ text: 'Bad', start: null, translations: { zz: 'Unknown' } }] }), false);
  assert.equal(validImportedTrack({ ...imported, audioUri: '' }), false);
  assert.equal(validImportedTrack({ ...imported, imported: false }), false);
  assert.equal(validImportedTrack({ ...imported, lines: [imported.lines[1], imported.lines[0]] }), false);
});

test('saved phrases from imported songs survive reload when their local catalogue is available', () => {
  const phrase = { trackId: imported.id, line: 1, target: 'en' };
  const json = JSON.stringify([phrase]);
  assert.deepEqual(readSaved(json, [...tracks, imported]), [phrase]);
  assert.deepEqual(readSaved(json), []);
  assert.deepEqual(readSaved(JSON.stringify([{ ...phrase, line: 2 }]), [imported]), []);
});

test('all existing demo sessions retain their original timing and translations', () => {
  for (const track of tracks) {
    assert.equal(trackLines(track).length, 8);
    assert.equal(activeTrackLine(track, 6), 1);
    assert.equal(trackLineEnd(track, 7, 48), 48);
    for (const code of languageCodes.filter(code => code !== track.language)) assert.equal(trackTranslation(track, 3, code), verse[code][3]);
  }
});
