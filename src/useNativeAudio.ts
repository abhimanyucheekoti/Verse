import { useEffect, useMemo, useRef, useState } from 'react';
import { setAudioModeAsync, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { DURATION, trackLineEnd, trackLineStart, type Track } from './catalog';

const demoSource = require('../assets/under-one-sky.wav');

export function useNativeAudio(track: Track) {
  const source = useMemo(() => track.audioUri ? { uri: track.audioUri } : demoSource, [track.audioUri]);
  const player = useAudioPlayer(null, { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const stopAt = useRef<number | null>(null);
  const pendingSeek = useRef<number | null>(null);
  const [repeat, setRepeat] = useState(false);
  const [error, setError] = useState('');
  const loaded = status.isLoaded && player.isLoaded && Number.isFinite(status.duration) && status.duration > 0;
  const duration = loaded ? status.duration : track.imported ? 0 : DURATION;

  useEffect(() => {
    setAudioModeAsync({ playsInSilentMode: true }).catch(() => setError('Audio setup failed. Check your device sound settings.'));
  }, []);
  useEffect(() => {
    stopAt.current = null; pendingSeek.current = 0;
    try { player.pause(); player.replace(source); setError(''); }
    catch { setError('This audio could not be opened. Try another recording.'); }
  }, [source, track.id, player]);
  useEffect(() => { player.loop = repeat; }, [player, repeat, track.id]);
  useEffect(() => {
    if (status.playbackState === 'error') setError('This recording could not be decoded. Try another MP3, M4A, or WAV file.');
  }, [status.playbackState]);
  useEffect(() => {
    if (loaded && pendingSeek.current !== null) {
      const value = Math.min(status.duration, pendingSeek.current); pendingSeek.current = null;
      player.seekTo(value).catch(() => setError('Could not jump to this line. Try again.'));
    }
    if (stopAt.current !== null && status.currentTime >= stopAt.current) { player.pause(); stopAt.current = null; }
  }, [loaded, status.currentTime, status.duration, player]);

  async function seek(value: number) {
    stopAt.current = null;
    const next = Math.max(0, Number.isFinite(value) ? value : 0);
    if (!player.isLoaded) { pendingSeek.current = next; return; }
    try { await player.seekTo(Math.min(player.duration, next)); }
    catch { setError('Could not jump to this line. Try again.'); }
  }
  async function toggle() {
    stopAt.current = null;
    try {
      if (status.playing) player.pause();
      else { if (status.currentTime >= duration - .05) await player.seekTo(0); player.play(); }
      setError('');
    } catch { setError('Playback could not start. Try another MP3, M4A, or WAV recording.'); }
  }
  async function replay(index: number) {
    const start = trackLineStart(track, index), end = trackLineEnd(track, index, duration);
    if (start === null || end === null || !loaded) return;
    try { setRepeat(false); player.loop = false; await player.seekTo(start); stopAt.current = end; player.play(); setError(''); }
    catch { setError('This line could not be replayed. Try again.'); }
  }
  return { time: loaded ? status.currentTime : 0, duration, playing: loaded && status.playing, loaded, repeat, setRepeat, seek, toggle, replay, error };
}
