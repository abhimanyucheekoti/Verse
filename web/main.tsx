import { useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ArrowLeft, ArrowRight, AudioLines, Bookmark, Check, ChevronDown, Compass, Globe2, Headphones, Languages, Pause, Play, Repeat2, RotateCcw, Search, SkipBack, SkipForward, Sparkles, Trash2, Type, Upload, X } from 'lucide-react';
import { formatTime, languageCodes, languages, activeTrackLine, trackLineStart, trackLines, trackReading, trackTranslation, phraseKey, tracks, type Language, type Track } from '../src/catalog';
import { useLibrary, type Storage } from '../src/useLibrary';
import { useAudio } from './useAudio';
import { useImports } from '../src/useImports';
import { browserImports } from './importRepository';
import { ImportForm } from './ImportForm';
import { privacySections } from '../src/privacy';
import { createTranslationClient, missingTranslationLines, supportsTranslation } from '../src/translation';
import { useTranslation } from '../src/useTranslation';
import './styles.css';

const translationClient = createTranslationClient({ baseUrl: import.meta.env.VITE_TRANSLATION_API_URL ?? '', allowInsecureLocal: import.meta.env.DEV });

const storage: Storage = {
  getItem: async key => localStorage.getItem(key),
  setItem: async (key, value) => { localStorage.setItem(key, value); },
};

function Cover({ track, small = false }: { track: Track; small?: boolean }) {
  return <div className={`cover ${small ? 'small' : ''}`} style={{ '--cover-color': track.color } as CSSProperties} aria-hidden="true">
    <div className="cover-sun" /><div className="cover-orbit orbit-one" /><div className="cover-orbit orbit-two" />
    <span className="cover-symbol">{track.symbol}</span><span className="cover-caption">VERSE SESSIONS / 001</span>
  </div>;
}

function Sheet({ title, close, children }: { title: string; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close); closeRef.current = close;
  const id = useId();
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    const elements = () => [...(ref.current?.querySelectorAll<HTMLElement>('button:not(:disabled), input, [tabindex="0"]') ?? [])];
    elements()[0]?.focus();
    const keydown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') closeRef.current();
      if (e.key !== 'Tab') return;
      const controls = elements(), first = controls[0], last = controls.at(-1);
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', keydown);
    return () => { document.removeEventListener('keydown', keydown); previous?.focus(); };
  }, []);
  return <div className="scrim" onClick={e => { if (e.target === e.currentTarget) close(); }}>
    <div ref={ref} className="sheet" role="dialog" aria-modal="true" aria-labelledby={id}>
      <div className="sheet-handle" /><div className="sheet-heading"><h2 id={id}>{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={close}><X size={21} /></button></div>
      {children}
    </div>
  </div>;
}

function LyricRow({ original, translated, reading, active, full, onSeek, onHold, index }: {
  original: string; translated: string; reading?: string; active: boolean; full: boolean; onSeek: () => void; onHold: () => void; index: number;
}) {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const held = useRef(false);
  const start = useRef({ x: 0, y: 0 });
  const cancel = () => { if (timer.current) clearTimeout(timer.current); timer.current = null; };
  useEffect(() => cancel, []);
  return <button data-line={index} className={`lyric-row ${active ? 'active' : ''} ${full ? 'two-columns' : ''}`}
    aria-label={`${original}. Hold to translate; use keyboard activation to translate.`}
    aria-current={active ? 'true' : undefined}
    onPointerDown={e => {
      if (e.button !== 0) return;
      cancel(); held.current = false; start.current = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => { held.current = true; onHold(); }, 500);
    }}
    onPointerMove={e => { if (Math.hypot(e.clientX - start.current.x, e.clientY - start.current.y) > 10) cancel(); }}
    onPointerUp={cancel} onPointerCancel={cancel} onPointerLeave={cancel}
    onContextMenu={e => e.preventDefault()}
    onClick={e => { if (e.detail === 0) onHold(); else if (!held.current) onSeek(); }}>
    <span className="original"><span>{original}</span>{reading && <small>{reading}</small>}</span>
    {full && <span className="translation">{translated}</span>}
  </button>;
}

function App() {
  const [track, setTrack] = useState<Track>(tracks[0]);
  const [target, setTarget] = useState<Language>('en');
  const [full, setFull] = useState(true);
  const [readings, setReadings] = useState(false);
  const [tab, setTab] = useState<'discover' | 'player' | 'saved'>('player');
  const [selectedLine, setSelectedLine] = useState<number | null>(null);
  const [pickLanguage, setPickLanguage] = useState(false);
  const [search, setSearch] = useState('');
  const [languageSearch, setLanguageSearch] = useState('');
  const [follow, setFollow] = useState(true);
  const [pendingSeek, setPendingSeek] = useState<number | null>(null);
  const lyricScroll = useRef<HTMLDivElement>(null);
  const imports = useImports(browserImports);
  const allTracks = useMemo(() => [...imports.items, ...tracks], [imports.items]);
  const library = useLibrary(storage, allTracks, imports.ready && !imports.error);
  const audio = useAudio(track);
  const lines = useMemo(() => trackLines(track), [track]);
  const activeLine = activeTrackLine(track, audio.time);
  const [importing, setImporting] = useState(false);
  const [showPrivacy, setShowPrivacy] = useState(false);
  const [removing, setRemoving] = useState<Track | null>(null);
  const [removeError, setRemoveError] = useState('');
  const translation = useTranslation({ track, target, full, selectedLine, visible: tab === 'player', client: translationClient, save: imports.saveTranslations, update: updated => setTrack(current => current.id === updated.id ? updated : current) });
  const missingTranslations = missingTranslationLines(track, target).length;
  function openLine(index: number) {
    setSelectedLine(index);
    if (track.imported && missingTranslationLines(track, target, index).length) translation.request({ line: index });
  }

  useEffect(() => {
    if (pendingSeek !== null) { audio.seek(pendingSeek); setPendingSeek(null); }
  }, [pendingSeek, track.id]);

  useEffect(() => {
    if (tab !== 'player' || !follow || activeLine === null) return;
    const area = lyricScroll.current;
    const row = area?.querySelector<HTMLElement>(`[data-line="${activeLine}"]`);
    if (area && row) area.scrollTo({ top: Math.max(0, row.offsetTop - area.clientHeight * .28), behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }, [activeLine, follow, tab, full, readings]);

  function chooseTrack(next: Track) {
    setTrack(next); if (next.language === target) setTarget(next.language === 'en' ? 'hi' : 'en');
    setSelectedLine(null); setFollow(true); setTab('player');
  }
  function adjacent(direction: number) {
    const i = allTracks.findIndex(t => t.id === track.id);
    chooseTrack(allTracks[(i + direction + allTracks.length) % allTracks.length]);
  }
  const currentPhrase = selectedLine === null ? null : { trackId: track.id, line: selectedLine, target };
  const filtered = tracks.filter(t => `${t.title} ${t.subtitle} ${t.mood} ${languages[t.language].name} ${languages[t.language].native}`.toLowerCase().includes(search.toLowerCase()));

  return <div className="app-shell">
    <header className="brand-bar"><a href="#" className="brand" onClick={e => { e.preventDefault(); setTab('discover'); }}>verse<span>✳</span></a><span className="brand-tag">MUSIC, UNDERSTOOD.</span><span className="prototype-badge">PREVIEW</span></header>
    {tab === 'player' && <>
      <div className="player-heading"><button className="icon-button" aria-label="Browse songs" onClick={() => setTab('discover')}><ArrowLeft size={21} /></button><span>YOUR LISTENING ROOM</span><button className="icon-button" aria-label="Add your song" disabled={!imports.ready || !!imports.error} onClick={() => setImporting(true)}><Upload size={20} /></button></div>
      <section className="track-card" aria-label="Current track"><Cover track={track} /><div className="track-info"><p className="eyebrow"><span className="live-dot" />{languages[track.language].name.toUpperCase()} SESSION</p><h1 lang={track.language}>{track.title}</h1><p className="subtitle">{track.subtitle}</p><p className="artist">{track.imported ? 'On this device' : 'Verse Sessions'} <span>·</span> {track.mood}</p></div></section>
      <div className="demo-label"><Headphones size={12} /> {track.imported ? `Local audio · ${track.mood}` : 'Instrumental demo · original practice lyrics'}</div>
      <section className="translation-controls" aria-label="Translation settings">
        <div className="translation-top"><div><Languages size={19} /><span>Side-by-side translation</span></div><button className={`switch ${full ? 'on' : ''}`} role="switch" aria-checked={full} aria-label="Side-by-side translation" onClick={() => { setFull(!full); if (!full && track.imported) translation.request(); }}><span /></button></div>
        <div className="translation-bottom"><span>{languages[track.language].native}</span><ArrowRight size={13} /><button className="language-select" onClick={() => { setLanguageSearch(''); setPickLanguage(true); }}>{languages[target].native}<ChevronDown size={14} /></button><button className={`reading-toggle ${readings ? 'selected' : ''}`} aria-pressed={readings} aria-label="Show pronunciation" disabled={!!track.imported} onClick={() => setReadings(!readings)}><Type size={14} /> Pronunciation</button></div>
      </section>
      {track.imported && (missingTranslations > 0 || translation.busy) && <div className="online-translation" aria-live="polite"><div><span>{translation.busy ? 'Translating lyrics…' : translation.checking ? 'Checking installed models…' : translation.pairAvailable === false ? 'Online models are not installed for this pair' : `${missingTranslations} lines to translate into ${languages[target].name}`}</span>{translation.busy ? <button onClick={translation.cancel}>Cancel</button> : <button disabled={translation.checking} onClick={() => translation.request()}>{translation.checking ? 'Checking…' : translation.pairAvailable === false ? 'Check models' : translation.error ? 'Retry translation' : 'Translate lyrics'}</button>}</div>{translation.error && <p role="alert">{translation.error}</p>}</div>}
      {audio.loaded && lines.some(line => line.start !== null && line.start >= audio.duration) && <p className="import-notice">Some timestamps exceed this recording. Check your LRC file.</p>}
      <div className="lyric-heading"><span>{languages[track.language].name.toUpperCase()}</span>{full && <span>{languages[target].name.toUpperCase()}</span>}</div>
      <div ref={lyricScroll} className="lyrics-scroll" onTouchMove={() => setFollow(false)} onWheel={() => setFollow(false)} aria-label="Synchronized lyrics">
        <div className="lyrics-inner">{lines.map((line, i) => <LyricRow key={`${track.id}-${i}`} index={i} original={line.text || '♪'} translated={trackTranslation(track, i, target) ?? '—'} reading={readings ? trackReading(track, i) : undefined} active={i === activeLine && !!line.text} full={full} onSeek={() => { const start = trackLineStart(track, i); if (start !== null) { audio.seek(start); setFollow(true); } else openLine(i); }} onHold={() => openLine(i)} />)}</div>
      </div>
      <div className="lyric-tip">{follow ? <><Sparkles size={13} /><span>{lines[0]?.start === null ? 'Untimed lyrics · hold a line to explore' : 'Hold any line. Find its meaning.'}</span></> : <button className="follow-button" onClick={() => setFollow(true)}><AudioLines size={14} /> Follow current line</button>}</div>
    </>}

    {tab === 'discover' && <main className="page-scroll discover">
      <p className="eyebrow accent">A WORLD WITHIN YOUR HEADPHONES</p><h1>Different languages.<br /><em>Same feeling.</em></h1><p className="intro">Find your next favourite sound.<br />Understand the words along the way.</p>
      <label className="search"><Search size={18} /><input aria-label="Search sessions" placeholder="Search a language or a sound" value={search} onChange={e => setSearch(e.target.value)} />{search && <button className="icon-button" aria-label="Clear search" onClick={() => setSearch('')}><X size={16} /></button>}</label>
      <button className="import-card" disabled={!imports.ready || !!imports.error} onClick={() => setImporting(true)}><Upload size={22} /><span><strong>Add your own song</strong><small>Choose audio + lyrics · stored on this device</small></span><ArrowRight size={18} /></button>
      {imports.items.length > 0 && <><div className="section-title"><h2>My music</h2><span>{imports.items.length} songs</span></div><div className="imported-list">{imports.items.filter(t => `${t.title} ${languages[t.language].name}`.toLowerCase().includes(search.toLowerCase())).map(t => <div className="imported-song" key={t.id}><button className="mini-track" onClick={() => chooseTrack(t)}><Cover track={t} small /><div><strong>{t.title}</strong><span>{languages[t.language].name} · {t.mood}</span></div></button><button className="icon-button" aria-label={`Remove song ${t.title}`} disabled={imports.busy} onClick={() => { setRemoveError(''); setRemoving(t); }}><Trash2 size={17} /></button></div>)}</div></>}
      <div className="section-title"><h2>Across the world</h2><span>4 sessions</span></div>
      <div className="track-grid">{filtered.map(t => <button key={t.id} className="discover-track" onClick={() => chooseTrack(t)}><Cover track={t} /><div className="discover-track-heading"><span>{languages[t.language].name}</span><span className="round-play"><Play size={14} fill="currentColor" /></span></div><h3 lang={t.language}>{t.title}</h3><p>{t.mood} <span>·</span> 0:48</p></button>)}</div>
      {!filtered.length && <div className="empty"><Search /><h2>No matching sessions</h2><p>Try Japanese, Korean, German, or Russian.</p></div>}
      <div className="learn-note"><Globe2 size={22} /><div><h3>Your language. Your way.</h3><p>Translate these practice lyrics into English, Hindi, Telugu, Tamil, German, Russian, Japanese, or Korean.</p></div></div>
      <p className="content-note">Prototype collection · Four language versions of one original verse, paired with the same instrumental. Sample translations need native-speaker review before release.</p>
      <button className="privacy-button" onClick={() => setShowPrivacy(true)}>Privacy policy</button>
    </main>}

    {tab === 'saved' && <main className="page-scroll saved-page"><p className="eyebrow accent">A LITTLE MORE WITH EVERY LISTEN</p><h1>Words that<br /><em>stay with you.</em></h1><p className="intro">Your collection of lines worth remembering.</p><div className="section-title"><h2>Saved phrases</h2><span>{library.saved.length} {library.saved.length === 1 ? 'phrase' : 'phrases'}</span></div>
      {!library.ready && <p>Loading your phrases…</p>}
      {library.ready && library.saved.length === 0 && <div className="empty"><Bookmark size={32} /><h2>Your first phrase is waiting</h2><p>Hold a lyric line, then tap Save phrase.<br />You can come back to it here.</p><button className="primary" onClick={() => setTab('player')}>Find a phrase <ArrowRight size={17} /></button></div>}
      {library.saved.map(p => { const sourceTrack = allTracks.find(t => t.id === p.trackId); if (!sourceTrack) return null; return <article className="saved-card" key={phraseKey(p)}><div className="saved-meta"><span>{languages[sourceTrack.language].name} <ArrowRight size={11} /> {languages[p.target].name}</span><button className="icon-button" aria-label={`Remove saved phrase ${trackLines(sourceTrack)[p.line]?.text || '♪'}`} onClick={() => library.toggle(p)}><Trash2 size={17} /></button></div><p className="saved-original" lang={sourceTrack.language}>{trackLines(sourceTrack)[p.line]?.text || '♪'}</p><p className="saved-translation" lang={p.target}>{trackTranslation(sourceTrack, p.line, p.target) ?? 'Translation not added'}</p><button className="text-button" onClick={() => { chooseTrack(sourceTrack); setTarget(p.target); setPendingSeek(trackLineStart(sourceTrack, p.line)); }}>Open in player <ArrowRight size={13} /></button></article>; })}
    </main>}

    {(audio.error || library.storageError || imports.error) && <p className="error" role="alert">{audio.error || library.storageError || imports.error}</p>}
    {tab === 'player' ? <section className="transport" aria-label="Playback controls">
      <input className="seek" type="range" min="0" max={audio.duration || 1} step="0.1" value={Math.min(audio.time, audio.duration)} disabled={!audio.loaded} aria-label="Playback position" aria-valuetext={formatTime(audio.time)} onChange={e => { audio.seek(Number(e.target.value)); setFollow(true); }} style={{ '--progress': `${audio.duration ? audio.time / audio.duration * 100 : 0}%` } as CSSProperties} />
      <div className="timestamps"><span>{formatTime(audio.time)}</span><span>{formatTime(audio.duration)}</span></div>
      <div className="transport-buttons"><button className={`icon-button ${audio.repeat ? 'accent' : ''}`} aria-label="Repeat session" aria-pressed={audio.repeat} onClick={() => audio.setRepeat(!audio.repeat)}><Repeat2 size={21} /></button><button className="icon-button" aria-label="Previous session" onClick={() => adjacent(-1)}><SkipBack size={23} fill="currentColor" /></button><button className="play-button" aria-label={audio.playing ? 'Pause' : 'Play'} disabled={!audio.loaded} onClick={audio.toggle}>{audio.playing ? <Pause size={25} fill="currentColor" /> : <Play size={25} fill="currentColor" />}</button><button className="icon-button" aria-label="Next session" onClick={() => adjacent(1)}><SkipForward size={23} fill="currentColor" /></button><button className="icon-button" aria-label="Replay current line" disabled={activeLine === null || !audio.loaded} onClick={() => { if (activeLine !== null) audio.replay(activeLine); }}><RotateCcw size={21} /></button></div>
    </section> : <div className="mini-player"><button className="mini-track" onClick={() => setTab('player')}><Cover track={track} small /><div><strong>{track.title}</strong><span>{languages[track.language].name} · {track.imported ? 'Your music' : 'Verse Sessions'}</span></div></button><button className="icon-button" aria-label={audio.playing ? 'Pause' : 'Play'} disabled={!audio.loaded} onClick={audio.toggle}>{audio.playing ? <Pause size={21} fill="currentColor" /> : <Play size={21} fill="currentColor" />}</button></div>}
    <nav className="bottom-nav" aria-label="Main navigation">{([{ key: 'discover', label: 'Discover', icon: Compass }, { key: 'player', label: 'Listen', icon: AudioLines }, { key: 'saved', label: 'Saved', icon: Bookmark }] as const).map(({ key, label, icon: Icon }) => <button key={key} className={tab === key ? 'active' : ''} aria-current={tab === key ? 'page' : undefined} onClick={() => setTab(key)}><Icon size={21} /><span>{label}</span>{tab === key && <i />}</button>)}</nav>

    {translation.consent && <Sheet title="Translate lyrics online?" close={translation.decline}><p className="sheet-intro">Verse sends lyric text and the selected languages to its self-hosted LibreTranslate server. Audio files, song titles, and timestamps stay on your device.</p><p className="sheet-intro">With full translation on, the selected song’s missing lyrics are translated automatically. With it off, only lines you open are sent. Results are saved on this device. Permission lasts for this app session and can be turned off under Privacy policy.</p><div className="sheet-actions"><button className="secondary" onClick={translation.decline}>Not now</button><button className="primary" onClick={translation.grant}>Allow and translate</button></div></Sheet>}
    {showPrivacy && <Sheet title="Verse privacy policy" close={() => setShowPrivacy(false)}>{privacySections.map(section => <section className="privacy-section" key={section.title}><h3>{section.title}</h3><p>{section.text}</p></section>)}{translation.allowed && <button className="secondary" onClick={translation.revoke}>Turn off online translation for this session</button>}</Sheet>}
    {importing && <Sheet title="Your song. Your words." close={() => { if (!imports.busy) setImporting(false); }}><ImportForm busy={imports.busy} add={imports.add} done={next => { chooseTrack(next); const provided = Object.keys(next.lines?.[0].translations ?? {})[0] as Language | undefined; if (provided) setTarget(provided); setImporting(false); }} /></Sheet>}
    {removing && <Sheet title="Remove this song?" close={() => { if (!imports.busy) setRemoving(null); }}><p className="sheet-intro">Remove “{removing.title}”, its lyrics, and its saved phrases from this local library. Your original file is kept.</p>{removeError && <p className="form-error" role="alert">{removeError}</p>}<button className="primary" disabled={imports.busy} onClick={async () => { try { if (track.id === removing.id) chooseTrack(tracks[0]); await imports.remove(removing); library.removeTrack(removing.id); setRemoving(null); } catch (e) { setRemoveError(e instanceof Error ? e.message : 'The song could not be removed.'); } }}>{imports.busy ? 'Removing…' : 'Remove local song'}</button></Sheet>}
    {pickLanguage && <Sheet title="A language that feels like home" close={() => setPickLanguage(false)}><p className="sheet-intro">Translate {languages[track.language].name} practice lyrics into…</p><label className="search"><Search size={17} /><input aria-label="Search translation languages" placeholder="Find your language" value={languageSearch} onChange={e => setLanguageSearch(e.target.value)} /></label><div className="language-list">{languageCodes.filter(code => code !== track.language && `${languages[code].name} ${languages[code].native}`.toLowerCase().includes(languageSearch.toLowerCase())).map(code => <button key={code} onClick={() => { setTarget(code); setPickLanguage(false); }}><span className="language-native">{languages[code].native}</span><span>{languages[code].name}</span>{track.imported && translation.capabilities && !supportsTranslation(translation.capabilities, track.language, code) && <small className="manual-only">Manual only</small>}{code === target && <Check size={20} className="accent" />}</button>)}</div></Sheet>}
    {selectedLine !== null && currentPhrase && !translation.consent && <Sheet title="A little closer to the words" close={() => setSelectedLine(null)}><p className="eyebrow">{languages[track.language].name.toUpperCase()} · LINE {selectedLine + 1}</p><p className="sheet-original" lang={track.language}>{lines[selectedLine]?.text || '♪'}</p>{trackReading(track, selectedLine) && <p className="sheet-reading">{trackReading(track, selectedLine)}</p>}<div className="meaning"><span className="eyebrow">MEANING IN {languages[target].name.toUpperCase()}</span><p lang={target}>{trackTranslation(track, selectedLine, target) ?? (translation.busy ? 'Translating…' : 'Translation not added yet.')}</p></div>{track.imported && missingTranslationLines(track, target, selectedLine).length > 0 && <button className="text-button" disabled={translation.busy} onClick={() => translation.request({ line: selectedLine })}>{translation.busy ? 'Translating…' : 'Translate this line online'}</button>}{track.imported && translation.error && <p className="form-error" role="alert">{translation.error}</p>}<p className="sheet-footnote">{track.imported ? 'Translations may be machine-generated. Lyrics can be poetic; check the meaning.' : 'Sample translation · Lyrics can be poetic; everyday phrasing may differ.'}</p><div className="sheet-actions"><button className="secondary" disabled={trackLineStart(track, selectedLine) === null || !audio.loaded || (trackLineStart(track, selectedLine) ?? 0) >= audio.duration} onClick={() => { audio.replay(selectedLine); setFollow(true); setSelectedLine(null); }}><RotateCcw size={17} /> Replay line</button><button className="primary" disabled={!library.ready || !!library.storageError} onClick={() => library.toggle(currentPhrase)}>{library.isSaved(currentPhrase) ? <Check size={17} /> : <Bookmark size={17} />}{library.isSaved(currentPhrase) ? 'Saved' : 'Save phrase'}</button></div></Sheet>}
  </div>;
}

createRoot(document.getElementById('root')!).render(<App />);
