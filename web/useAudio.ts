import { useEffect, useRef, useState } from 'react';
import demoSource from '../assets/under-one-sky.wav';
import { DURATION, trackLineEnd, trackLineStart, type Track } from '../src/catalog';

export function useAudio(track: Track) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const stopAt = useRef<number | null>(null);
  const pendingSeek = useRef<number | null>(null);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(track.imported ? 0 : DURATION);
  const [playing, setPlaying] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const [error, setError] = useState('');
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    const element = new Audio(track.audioUri ?? demoSource);
    element.preload = 'auto'; audio.current = element;
    stopAt.current = null; pendingSeek.current = null;
    setTime(0); setPlaying(false); setLoaded(false); setError('');
    setDuration(track.imported ? 0 : DURATION);
    const tick = () => {
      if (stopAt.current !== null && element.currentTime >= stopAt.current) { element.pause(); stopAt.current = null; }
      setTime(element.currentTime);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const onLoaded = () => {
      if (!Number.isFinite(element.duration) || element.duration <= 0) { setError('This audio file has no readable duration. Try another MP3, M4A, or WAV file.'); return; }
      setDuration(element.duration); setLoaded(true);
      if (pendingSeek.current !== null) { element.currentTime = Math.min(element.duration, pendingSeek.current); setTime(element.currentTime); pendingSeek.current = null; }
    };
    const onError = () => { setLoaded(false); setPlaying(false); setError('This audio could not be played. Its format may not be supported or the file may be damaged.'); };
    element.addEventListener('timeupdate', tick); element.addEventListener('play', onPlay);
    element.addEventListener('pause', onPause); element.addEventListener('ended', onPause);
    element.addEventListener('canplay', onLoaded); element.addEventListener('error', onError);
    return () => {
      element.pause();
      element.removeEventListener('timeupdate', tick); element.removeEventListener('play', onPlay);
      element.removeEventListener('pause', onPause); element.removeEventListener('ended', onPause);
      element.removeEventListener('canplay', onLoaded); element.removeEventListener('error', onError);
      element.removeAttribute('src'); element.load(); audio.current = null;
    };
  }, [track.id, track.audioUri]);
  useEffect(() => { if (audio.current) audio.current.loop = repeat; }, [repeat, track.id]);

  async function play() {
    try { await audio.current?.play(); setError(''); }
    catch { setError('Playback could not start. Tap play to try again.'); }
  }
  function seek(value: number) {
    stopAt.current = null;
    const next = Math.max(0, Number.isFinite(value) ? value : 0);
    if (audio.current && audio.current.readyState >= 1) { audio.current.currentTime = Math.min(audio.current.duration, next); setTime(audio.current.currentTime); }
    else pendingSeek.current = next;
  }
  function toggle() {
    stopAt.current = null;
    if (audio.current?.paused) { if (time >= duration - .05) seek(0); void play(); }
    else audio.current?.pause();
  }
  function replay(index: number) {
    const start = trackLineStart(track, index), end = trackLineEnd(track, index, duration);
    if (start === null || end === null || !loaded) return;
    setRepeat(false); if (audio.current) audio.current.loop = false;
    seek(start); stopAt.current = end; void play();
  }
  return { time, duration, playing, repeat, setRepeat, error, loaded, seek, toggle, replay };
}
