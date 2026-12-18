import type { ReactNode } from 'react';
import type { Song } from '../lib/types';
import type { PlayerApi } from '../lib/usePlayer';
import { PlayerCard } from './PlayerCard';
import { Lyrics } from './Lyrics';

interface ListenViewProps {
  song: Song;
  player: PlayerApi;
  onToggle(): void;
  onSeek(t: number): void;
  onSong(next: Song): void;
  children?: ReactNode;
}

export function ListenView({ song, player, onToggle, onSeek, onSong, children }: ListenViewProps) {
  return (
    <div className="listen-grid">
      <PlayerCard song={song} player={player} onToggle={onToggle} onSeek={onSeek}>
        {children}
      </PlayerCard>
      <Lyrics song={song} time={player.time} onSeek={onSeek} onSong={onSong} />
    </div>
  );
}
