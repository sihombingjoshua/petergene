import { useEffect, useMemo, useRef, useState } from 'react';
import type { Song } from './types';
import { loadYouTubeApi, type YTPlayer } from './youtube';

export interface PlayerApi {
  time: number;
  duration: number;
  playing: boolean;
  ready: boolean;
  ended: boolean;
  isYoutube: boolean;
  songId: string | null;
  audioRef: React.RefObject<HTMLAudioElement>;
  ytHostRef: React.RefObject<HTMLDivElement>;
  play(): void;
  pause(): void;
  toggle(): void;
  seek(t: number): void;
  getTime(): number;
}

export function usePlayer(song: Song | null): PlayerApi {
  const audioRef = useRef<HTMLAudioElement>(null);
  const ytHostRef = useRef<HTMLDivElement>(null);
  const ytRef = useRef<YTPlayer | null>(null);
  const [snap, setSnap] = useState({
    time: 0,
    duration: 0,
    playing: false,
    ready: false,
    ended: false,
    readySongId: null as string | null
  });

  const isYoutube = song?.kind === 'youtube';

  useEffect(() => {
    setSnap({ time: 0, duration: song?.duration || 0, playing: false, ready: false, ended: false, readySongId: null });
    if (!song || song.kind !== 'youtube' || !song.ytId) return;
    let cancelled = false;

    loadYouTubeApi().then(() => {
      const host = ytHostRef.current;
      if (cancelled || !host || !window.YT) return;
      const inner = document.createElement('div');
      host.appendChild(inner);
      ytRef.current = new window.YT.Player(inner, {
        videoId: song.ytId,
        width: '100%',
        height: '100%',
        playerVars: {
          controls: 0,
          disablekb: 1,
          modestbranding: 1,
          rel: 0,
          playsinline: 1
        },
        events: {
          onReady: (event: { target: YTPlayer }) => {
            setSnap((s) => ({
              ...s,
              ready: true,
              readySongId: song?.id ?? null,
              duration: event.target.getDuration()
            }));
          },
          onStateChange: (event: { data: number }) => {
            if (event.data === 0) setSnap((s) => ({ ...s, ended: true, playing: false }));
          }
        }
      });
    });

    return () => {
      cancelled = true;
      try {
        ytRef.current?.destroy();
      } catch {
        // player may already be gone
      }
      ytRef.current = null;
      if (ytHostRef.current) ytHostRef.current.innerHTML = '';
    };
  }, [song?.id, song?.kind, song?.ytId]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    const onMeta = () =>
      setSnap((s) => ({ ...s, ready: true, readySongId: song?.id ?? null, duration: audio.duration }));
    const onEnded = () => setSnap((s) => ({ ...s, ended: true, playing: false }));
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('durationchange', onMeta);
    audio.addEventListener('ended', onEnded);
    return () => {
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('durationchange', onMeta);
      audio.removeEventListener('ended', onEnded);
    };
  }, [song?.id]);

  useEffect(() => {
    let raf = 0;
    let lastTime = -1;
    let lastPlaying = false;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const yt = ytRef.current;
      const audio = audioRef.current;
      const time = yt ? yt.getCurrentTime() : audio ? audio.currentTime : 0;
      const playing = yt ? yt.getPlayerState() === 1 : audio ? !audio.paused && !audio.ended : false;
      const duration = yt ? yt.getDuration() : audio && Number.isFinite(audio.duration) ? audio.duration : 0;
      if (Math.abs(time - lastTime) > 0.02 || playing !== lastPlaying) {
        lastTime = time;
        lastPlaying = playing;
        setSnap((s) => ({
          ...s,
          time,
          playing,
          duration: duration || s.duration,
          ready: s.ready || duration > 0,
          ended: playing ? false : s.ended
        }));
      }
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const controls = useMemo(
    () => ({
      play() {
        if (ytRef.current) ytRef.current.playVideo();
        else void audioRef.current?.play().catch(() => {});
      },
      pause() {
        if (ytRef.current) ytRef.current.pauseVideo();
        else audioRef.current?.pause();
      },
      toggle() {
        if (ytRef.current) {
          if (ytRef.current.getPlayerState() === 1) ytRef.current.pauseVideo();
          else ytRef.current.playVideo();
        } else if (audioRef.current) {
          if (audioRef.current.paused) void audioRef.current.play().catch(() => {});
          else audioRef.current.pause();
        }
      },
      seek(t: number) {
        const clamped = Math.max(0, t);
        if (ytRef.current) ytRef.current.seekTo(clamped, true);
        else if (audioRef.current) audioRef.current.currentTime = clamped;
      },
      getTime() {
        if (ytRef.current) return ytRef.current.getCurrentTime();
        return audioRef.current?.currentTime ?? 0;
      }
    }),
    []
  );

  const { readySongId, ...rest } = snap;
  return {
    ...rest,
    ready: snap.ready && readySongId !== null && readySongId === song?.id,
    ...controls,
    isYoutube,
    songId: readySongId,
    audioRef,
    ytHostRef
  };
}
