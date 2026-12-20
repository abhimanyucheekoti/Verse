import { useState, type ChangeEvent } from 'react';
import { FileAudio, FileText, Upload } from 'lucide-react';
import { languages, languageCodes, type Language, type Track } from '../src/catalog';
import { MAX_LYRICS_BYTES, validateAudio, type AudioAttachment, type ImportDraft } from '../src/imports';

export function ImportForm({ busy, add, done }: { busy: boolean; add: (draft: ImportDraft, audio: AudioAttachment) => Promise<Track>; done: (track: Track) => void }) {
  const [audio, setAudio] = useState<AudioAttachment | null>(null);
  const [title, setTitle] = useState('');
  const [language, setLanguage] = useState<Language>('en');
  const [target, setTarget] = useState<Language>('hi');
  const [lyrics, setLyrics] = useState('');
  const [translation, setTranslation] = useState('');
  const [error, setError] = useState('');
  const [reading, setReading] = useState(false);
  async function readLyrics(event: ChangeEvent<HTMLInputElement>, translated: boolean) {
    const file = event.target.files?.[0]; event.target.value = '';
    if (!file) return;
    setReading(true); setError('');
    try {
      if (!/\.(txt|lrc)$/i.test(file.name) || file.size > MAX_LYRICS_BYTES) throw new Error('Choose a UTF-8 .txt or .lrc file smaller than 1 MB.');
      const text = await file.text();
      if (translated) setTranslation(text); else setLyrics(text);
    } catch (e) { setError(e instanceof Error ? e.message : 'This lyrics file could not be read.'); }
    finally { setReading(false); }
  }
  return <form className="import-form" onSubmit={async event => {
    event.preventDefault(); setError('');
    try {
      if (!audio) throw new Error('Choose an audio file first.');
      done(await add({ title, language, target, lyrics, translation }, audio));
    } catch (e) { setError(e instanceof Error ? e.message : 'This song could not be imported.'); }
  }}>
    <p className="sheet-intro">Add your own recording and lyrics to this browser’s local library. Online translation asks permission before sending lyric text; audio stays on this device.</p>
    <fieldset disabled={busy || reading}>
      <label className="file-picker"><FileAudio size={22} /><span><strong>{audio?.name ?? 'Choose audio'}</strong><small>MP3, M4A, or WAV · up to 100 MB</small></span><input aria-label="Choose audio file" type="file" accept="audio/mpeg,audio/mp4,audio/wav,.mp3,.m4a,.wav" onChange={event => {
        const file = event.target.files?.[0]; event.target.value = ''; if (!file) return;
        try { validateAudio(file); setAudio({ name: file.name, size: file.size, token: file }); setTitle(current => current || file.name.replace(/\.[^.]+$/, '')); setError(''); }
        catch (e) { setError(e instanceof Error ? e.message : 'Choose another audio file.'); }
      }} /></label>
      <label className="form-label">Song title<input aria-label="Song title" value={title} maxLength={120} onChange={e => setTitle(e.target.value)} placeholder="Give your song a name" required /></label>
      <label className="form-label">Song language<select aria-label="Song language" value={language} onChange={e => { const next = e.target.value as Language; setLanguage(next); if (target === next) setTarget(next === 'en' ? 'hi' : 'en'); }}>{languageCodes.map(code => <option key={code} value={code}>{languages[code].name} · {languages[code].native}</option>)}</select></label>
      <div className="form-label">Original lyrics<label className="file-inline"><FileText size={14} /> Import .txt / .lrc<input type="file" accept=".txt,.lrc,text/plain" aria-label="Import original lyrics file" onChange={event => void readLyrics(event, false)} /></label></div>
      <textarea aria-label="Original lyrics" value={lyrics} onChange={e => setLyrics(e.target.value)} placeholder={'Paste lyrics, one line per row…\n\nOr timed LRC:\n[00:01.00] First lyric line\n[00:06.50] Next lyric line'} required maxLength={MAX_LYRICS_BYTES} rows={7} />
      <p className="form-help">LRC timestamps enable highlighting and line replay. Plain text can be read and long-pressed, without automatic timing.</p>
      <details className="optional-translation"><summary>Add a translation (optional)</summary>
        <label className="form-label">Translation language<select aria-label="Translation language" value={target} onChange={e => setTarget(e.target.value as Language)}>{languageCodes.filter(code => code !== language).map(code => <option key={code} value={code}>{languages[code].name}</option>)}</select></label>
        <label className="file-inline"><FileText size={14} /> Import translated lyrics<input type="file" accept=".txt,.lrc,text/plain" aria-label="Import translated lyrics file" onChange={event => void readLyrics(event, true)} /></label>
        <textarea aria-label="Translated lyrics" value={translation} onChange={e => setTranslation(e.target.value)} placeholder="One translated line for each original line, in the same order" rows={5} maxLength={MAX_LYRICS_BYTES} />
      </details>
      <p className="form-help">You can translate online after import or long-press a line. Verse asks permission before sending lyrics to the self-hosted translation server.</p>
    </fieldset>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="primary import-submit" disabled={busy || reading} type="submit"><Upload size={17} />{busy ? 'Saving song…' : reading ? 'Reading lyrics…' : 'Add to my music'}</button>
  </form>;
}
