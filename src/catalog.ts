export const languages = {
  en: { name: 'English', native: 'English' },
  hi: { name: 'Hindi', native: 'हिन्दी' },
  te: { name: 'Telugu', native: 'తెలుగు' },
  ta: { name: 'Tamil', native: 'தமிழ்' },
  de: { name: 'German', native: 'Deutsch' },
  ru: { name: 'Russian', native: 'Русский' },
  ja: { name: 'Japanese', native: '日本語' },
  ko: { name: 'Korean', native: '한국어' },
} as const;

export type Language = keyof typeof languages;
export const languageCodes = Object.keys(languages) as Language[];
export const DURATION = 48;

// Original practice verse, written for this prototype. These are curated sample
// translations, not responses from a live translation service.
export const verse: Record<Language, readonly string[]> = {
  en: ['The night is quiet', 'A light shines far away', 'I walk beside you', 'The wind carries our song', 'We look at the same sky', 'A new morning will come', 'Stay here a little longer', 'Let us sing together'],
  hi: ['रात शांत है', 'दूर एक रोशनी चमकती है', 'मैं तुम्हारे साथ चलता हूँ', 'हवा हमारा गीत ले जाती है', 'हम एक ही आसमान देखते हैं', 'एक नई सुबह आएगी', 'थोड़ी देर और यहाँ रहो', 'आओ साथ गाएँ'],
  te: ['రాత్రి ప్రశాంతంగా ఉంది', 'దూరంగా ఒక వెలుగు మెరుస్తోంది', 'నేను నీ పక్కన నడుస్తాను', 'గాలి మన పాటను మోసుకెళ్తుంది', 'మనం ఒకే ఆకాశాన్ని చూస్తున్నాం', 'ఒక కొత్త ఉదయం వస్తుంది', 'ఇంకొంచెం సేపు ఇక్కడే ఉండు', 'మనం కలిసి పాడుదాం'],
  ta: ['இரவு அமைதியாக இருக்கிறது', 'தொலைவில் ஒரு ஒளி மின்னுகிறது', 'நான் உன் அருகில் நடக்கிறேன்', 'காற்று நம் பாடலை எடுத்துச் செல்கிறது', 'நாம் ஒரே வானத்தைப் பார்க்கிறோம்', 'ஒரு புதிய காலை வரும்', 'இன்னும் கொஞ்ச நேரம் இங்கே இரு', 'நாம் சேர்ந்து பாடுவோம்'],
  de: ['Die Nacht ist still', 'Ein Licht scheint in der Ferne', 'Ich gehe an deiner Seite', 'Der Wind trägt unser Lied', 'Wir schauen in denselben Himmel', 'Ein neuer Morgen wird kommen', 'Bleib noch ein wenig hier', 'Lass uns zusammen singen'],
  ru: ['Ночь тиха', 'Вдалеке сияет свет', 'Я иду рядом с тобой', 'Ветер несёт нашу песню', 'Мы смотрим на одно и то же небо', 'Наступит новое утро', 'Побудь здесь ещё немного', 'Давай споём вместе'],
  ja: ['夜は静かだ', '遠くで光が輝く', '君の隣を歩く', '風が僕らの歌を運ぶ', '同じ空を見上げる', '新しい朝が来る', 'もう少しここにいて', '一緒に歌おう'],
  ko: ['밤은 고요해', '멀리서 빛이 나', '나는 네 곁을 걸어', '바람이 우리 노래를 실어 나르고', '우리는 같은 하늘을 바라봐', '새로운 아침이 올 거야', '조금만 더 여기 있어 줘', '우리 함께 노래하자'],
};

const romanization: Partial<Record<Language, readonly string[]>> = {
  ja: ['Yoru wa shizuka da', 'Tōku de hikari ga kagayaku', 'Kimi no tonari o aruku', 'Kaze ga bokura no uta o hakobu', 'Onaji sora o miageru', 'Atarashii asa ga kuru', 'Mō sukoshi koko ni ite', 'Issho ni utaō'],
  ko: ['Bameun goyohae', 'Meolliseo bichi na', 'Naneun ne gyeoteul georeo', 'Barami uri noraereul sireo nareugo', 'Urineun gateun haneureul barabwa', 'Saeroun achimi ol geoya', 'Jogeumman deo yeogi isseo jwo', 'Uri hamkke noraehaja'],
  ru: ['Noch tikha', 'Vdaleke siyayet svet', 'Ya idu ryadom s toboy', 'Veter nesyot nashu pesnyu', 'My smotrim na odno i to zhe nebo', 'Nastupit novoye utro', 'Pobud zdes yeshchyo nemnogo', 'Davay spoyom vmeste'],
};

export type Track = {
  id: string;
  language: Language;
  title: string;
  subtitle: string;
  mood: string;
  color: string;
  symbol: string;
  audioUri?: string;
  imported?: true;
  lines?: LyricLine[];
};

export type LyricLine = { text: string; start: number | null; translations: Partial<Record<Language, string>> };

export function trackLines(track: Track): LyricLine[] {
  return track.lines ?? verse[track.language].map((text, i) => ({
    text, start: i * 6,
    translations: Object.fromEntries(languageCodes.filter(code => code !== track.language).map(code => [code, verse[code][i]])),
  }));
}

export function trackTranslation(track: Track, index: number, target: Language): string | undefined {
  const line = trackLines(track)[index];
  return target === track.language ? line?.text : line?.translations[target];
}

export function trackReading(track: Track, index: number): string | undefined {
  return track.imported ? undefined : pronunciation(track.language, index);
}

export function activeTrackLine(track: Track, seconds: number): number | null {
  const lines = trackLines(track);
  if (!Number.isFinite(seconds) || lines[0]?.start === null) return null;
  let active: number | null = null;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].start !== null && lines[i].start! <= seconds) active = i;
    else break;
  }
  return active;
}

export function trackLineStart(track: Track, index: number): number | null {
  return trackLines(track)[index]?.start ?? null;
}

export function trackLineEnd(track: Track, index: number, duration: number): number | null {
  const start = trackLineStart(track, index);
  if (start === null || duration <= start) return null;
  return Math.min(duration, trackLineStart(track, index + 1) ?? duration);
}

export const tracks: readonly Track[] = [
  { id: 'sky-ja', language: 'ja', title: '同じ空の下', subtitle: 'Under one sky', mood: 'Dream pop', color: '#d2c4fa', symbol: '空' },
  { id: 'sky-ko', language: 'ko', title: '같은 하늘 아래', subtitle: 'Under one sky', mood: 'Late-night lofi', color: '#b7dbcc', symbol: '밤' },
  { id: 'sky-de', language: 'de', title: 'Unter einem Himmel', subtitle: 'Under one sky', mood: 'Soft electronica', color: '#e8bf9c', symbol: 'ü' },
  { id: 'sky-ru', language: 'ru', title: 'Под одним небом', subtitle: 'Under one sky', mood: 'Ambient', color: '#afc9ee', symbol: 'я' },
];

export function lineAt(seconds: number): number {
  if (!Number.isFinite(seconds)) return 0;
  return Math.max(0, Math.min(7, Math.floor(seconds / 6)));
}

export function lineStart(index: number): number {
  return Math.max(0, Math.min(7, index)) * 6;
}

export function pronunciation(language: Language, index: number): string | undefined {
  return romanization[language]?.[index];
}

export function formatTime(seconds: number): string {
  const value = Number.isFinite(seconds) ? Math.max(0, Math.floor(seconds)) : 0;
  return `${Math.floor(value / 60)}:${String(value % 60).padStart(2, '0')}`;
}

export type SavedPhrase = { trackId: string; line: number; target: Language };
export function phraseKey(phrase: SavedPhrase): string {
  return `${phrase.trackId}:${phrase.line}:${phrase.target}`;
}

export function readSaved(raw: string | null, availableTracks: readonly Track[] = tracks): SavedPhrase[] {
  try {
    const data: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(data)) return [];
    const seen = new Set<string>();
    return data.filter((item): item is SavedPhrase => {
      if (!item || typeof item !== 'object') return false;
      const p = item as SavedPhrase;
      const track = availableTracks.find(t => t.id === p.trackId);
      if (!track || !Number.isInteger(p.line) || p.line < 0 || p.line >= trackLines(track).length || !languageCodes.includes(p.target) || p.target === track.language) return false;
      const key = phraseKey(p);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 1000);
  } catch { return []; }
}
