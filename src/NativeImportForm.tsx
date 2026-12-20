import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { languageCodes, languages, type Language, type Track } from './catalog';
import { MAX_LYRICS_BYTES, type AudioAttachment, type ImportDraft } from './imports';
import { pickAudio, pickLyrics } from './nativeImports';

export function NativeImportForm({ busy, add, done }: { busy: boolean; add: (draft: ImportDraft, audio: AudioAttachment) => Promise<Track>; done: (track: Track) => void }) {
  const [audio, setAudio] = useState<AudioAttachment | null>(null);
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState<Language>('en');
  const [target, setTarget] = useState<Language>('hi');
  const [lyrics, setLyrics] = useState('');
  const [translation, setTranslation] = useState('');
  const [includeTranslation, setIncludeTranslation] = useState(false);
  const [error, setError] = useState('');
  const [picking, setPicking] = useState(false);
  const disabled = busy || picking;

  async function pick(kind: 'audio' | 'lyrics' | 'translation') {
    if (disabled) return;
    setPicking(true); setError('');
    try {
      if (kind === 'audio') {
        const result = await pickAudio();
        if (result) { setAudio(result); setTitle(previous => previous || result.name.replace(/\.[^.]+$/, '')); }
      } else {
        const result = await pickLyrics();
        if (result !== null) { if (kind === 'lyrics') setLyrics(result); else setTranslation(result); }
      }
    } catch (e) { setError(e instanceof Error ? e.message : 'This file could not be opened.'); }
    finally { setPicking(false); }
  }
  function languagePicker(value: Language, update: (code: Language) => void, exclude?: Language) {
    return <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.chips}>{languageCodes.filter(code => code !== exclude).map(code => <Pressable key={code} disabled={disabled} accessibilityRole="button" accessibilityState={{ selected: value === code }} style={[s.chip, value === code && s.selected]} onPress={() => update(code)}><Text style={[s.chipText, value === code && s.accent]}>{languages[code].name}</Text></Pressable>)}</ScrollView>;
  }
  return <View>
    <Text style={s.help}>Choose a recording and add its lyrics to your private on-device library. Online translation asks permission before sending lyric text; audio stays on this device.</Text>
    <Pressable accessibilityRole="button" disabled={disabled} style={s.fileButton} onPress={() => { void pick('audio'); }}><Text style={s.accent}>{audio?.name ?? '＋ Choose audio file'}</Text><Text style={s.small}>MP3, M4A, or WAV · up to 100 MB</Text></Pressable>
    <Text style={s.label}>Song title</Text><TextInput editable={!disabled} accessibilityLabel="Song title" value={title} maxLength={120} onChangeText={setTitle} placeholder="Give your song a name" placeholderTextColor="#a6b09f" style={s.input} />
    <Text style={s.label}>Song language</Text>{languagePicker(language, code => { setLanguage(code); if (target === code) setTarget(code === 'en' ? 'hi' : 'en'); })}
    <View style={s.labelRow}><Text style={s.label}>Original lyrics</Text><Pressable disabled={disabled} accessibilityRole="button" onPress={() => { void pick('lyrics'); }}><Text style={s.link}>Import .txt / .lrc</Text></Pressable></View>
    <TextInput editable={!disabled} accessibilityLabel="Original lyrics" multiline textAlignVertical="top" maxLength={MAX_LYRICS_BYTES} value={lyrics} onChangeText={setLyrics} placeholder={'Paste lyrics, one line per row…\n\nOr timed LRC:\n[00:01.00] First lyric line\n[00:06.50] Next lyric line'} placeholderTextColor="#a6b09f" style={[s.input, s.textarea]} />
    <Text style={s.help}>LRC timestamps enable highlighting and line replay. Plain text can be read and long-pressed, without automatic timing.</Text>
    <Pressable disabled={disabled} accessibilityRole="button" onPress={() => setIncludeTranslation(!includeTranslation)}><Text style={s.translationHeading}>{includeTranslation ? '−' : '+'} Add a translation (optional)</Text></Pressable>
    {includeTranslation && <><Text style={s.label}>Translation language</Text>{languagePicker(target, setTarget, language)}<Pressable disabled={disabled} accessibilityRole="button" onPress={() => { void pick('translation'); }}><Text style={s.link}>Import translated .txt / .lrc</Text></Pressable><TextInput editable={!disabled} accessibilityLabel="Translated lyrics" multiline textAlignVertical="top" value={translation} onChangeText={setTranslation} maxLength={MAX_LYRICS_BYTES} placeholder="One translated line per original line, in the same order" placeholderTextColor="#a6b09f" style={[s.input, s.textarea]} /></>}
    <Text style={s.help}>Translate online after import or long-press a line. Verse asks permission before sending lyrics to the self-hosted translation server.</Text>
    {!!error && <Text style={s.error} accessibilityRole="alert">{error}</Text>}
    <Pressable accessibilityRole="button" disabled={disabled} style={[s.submit, disabled && { opacity: .5 }]} onPress={async () => {
      setError('');
      try {
        if (!audio) throw new Error('Choose an audio file first.');
        done(await add({ title, language, target, lyrics, translation: includeTranslation ? translation : '' }, audio));
      } catch (e) { setError(e instanceof Error ? e.message : 'This song could not be saved.'); }
    }}><Text style={s.submitText}>{busy ? 'Saving song…' : picking ? 'Opening file…' : 'Add to my music'}</Text></Pressable>
  </View>;
}
const s = StyleSheet.create({
  help: { fontSize: 11, color: '#a6b09f', lineHeight: 19, marginBottom: 17 }, accent: { color: '#d4f49a' }, small: { fontSize: 10, color: '#a6b09f', marginTop: 6 },
  fileButton: { borderWidth: 1, borderStyle: 'dashed', borderColor: '#61734e', borderRadius: 12, padding: 18, marginBottom: 20 }, label: { color: '#f2f2e9', fontSize: 12, marginBottom: 9 },
  input: { color: '#f2f2e9', backgroundColor: '#121812', borderWidth: 1, borderColor: '#3a4534', borderRadius: 9, padding: 12, fontSize: 12, marginBottom: 17 }, textarea: { height: 140, lineHeight: 20 },
  chips: { gap: 8, paddingBottom: 20 }, chip: { borderWidth: 1, borderColor: '#3a4534', borderRadius: 20, paddingHorizontal: 13, paddingVertical: 9 }, selected: { borderColor: '#d4f49a', backgroundColor: '#d4f49a0c' }, chipText: { fontSize: 11, color: '#a6b09f' },
  labelRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }, link: { color: '#d4f49a', fontSize: 11, marginBottom: 10 }, translationHeading: { color: '#d4f49a', fontSize: 12, marginBottom: 20 },
  error: { color: '#ffcdb0', fontSize: 12, lineHeight: 20, marginBottom: 16 }, submit: { alignItems: 'center', justifyContent: 'center', backgroundColor: '#d4f49a', borderRadius: 10, padding: 15 }, submitText: { color: '#243117', fontWeight: '600', fontSize: 13 },
});
