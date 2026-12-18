import type { ReactNode } from 'react';
import type { Song } from '../lib/types';
import type { PlayerApi } from '../lib/usePlayer';
import { coverUrl, streamUrl } from '../lib/api';
import { formatTime } from '../lib/lrc';
import { BackIcon, ForwardIcon, NoteIcon, PauseIcon, PlayIcon } from './icons';

interface PlayerCardProps {
  song: Song;
  player: PlayerApi;
  onToggle(): void;
  onSeek(t: number): void;
  children?: ReactNode;
}

export function PlayerCard({ song, player, onToggle, onSeek, children }: PlayerCardProps) {
  const cover = coverUrl(song);

  return (
    <section className="player-card">
      {player.isYoutube ? (
        <div className="video-frame">
          <div ref={player.ytHostRef} className="yt-host" />
        </div>
      ) : (
        <div className="cover-frame">
          {cover ? <img src={cover} alt={`Sampul ${song.title}`} /> : <div className="cover-empty"><NoteIcon size={42} /></div>}
        </div>
      )}

      <div className="song-meta">
        <h1 className="song-title">{song.title}</h1>
        <p className="song-artist">
          {song.artist}
          {song.album ? <span className="song-album"> · {song.album}</span> : null}
        </p>
      </div>

      <input
        className="seekbar"
        type="range"
        min={0}
        max={Math.max(player.duration, 1)}
        step={0.1}
        value={Math.min(player.time, player.duration || 0)}
        onChange={(event) => onSeek(Number(event.target.value))}
        aria-label="Posisi lagu"
      />
      <div className="time-row">
        <span>{formatTime(player.time)}</span>
        <span>{formatTime(player.duration)}</span>
      </div>

      <div className="transport">
        <button type="button" className="transport-btn" onClick={() => onSeek(player.time - 10)} aria-label="Mundur 10 detik">
          <BackIcon />
        </button>
        <button type="button" className="transport-btn transport-main" onClick={onToggle} aria-label={player.playing ? 'Jeda' : 'Putar'}>
          {player.playing ? <PauseIcon size={20} /> : <PlayIcon size={20} />}
        </button>
        <button type="button" className="transport-btn" onClick={() => onSeek(player.time + 10)} aria-label="Maju 10 detik">
          <ForwardIcon />
        </button>
      </div>

      {!player.ready && <p className="player-hint">Menyiapkan pemutar…</p>}
      {children}
      {song.kind === 'upload' && <audio ref={player.audioRef} src={streamUrl(song)} preload="metadata" />}
    </section>
  );
}
