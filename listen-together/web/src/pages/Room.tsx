import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import type { Song } from '../lib/types';
import { usePlayer } from '../lib/usePlayer';
import { useRoom } from '../lib/useRoom';
import { ListenView } from '../components/ListenView';
import { Playlist } from '../components/Playlist';
import { CopyIcon, DotIcon, UsersIcon } from '../components/icons';

export function Room() {
  const params = useParams();
  const code = (params.code || '').toUpperCase();
  const navigate = useNavigate();
  const [song, setSong] = useState<Song | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const player = usePlayer(song);
  const room = useRoom(code, player);

  const pendingPlayRef = useRef(false);
  const lastRoomSongRef = useRef<string | null>(null);
  const handledEndRef = useRef(false);

  useEffect(() => {
    if (!code) return;
    let cancelled = false;
    setSong(null);
    setError(null);
    api
      .room(code)
      .then((info) => api.song(info.songId))
      .then((next) => {
        if (!cancelled) setSong((current) => current ?? next);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Room tidak ditemukan');
      });
    return () => {
      cancelled = true;
    };
  }, [code]);

  useEffect(() => {
    const id = room.currentSongId;
    if (!id || id === song?.id) return;
    let cancelled = false;
    api
      .song(id)
      .then((next) => {
        if (!cancelled) setSong(next);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Gagal memuat lagu');
      });
    return () => {
      cancelled = true;
    };
  }, [room.currentSongId, song?.id]);

  useEffect(() => {
    const id = room.currentSongId;
    if (!id) return;
    if (lastRoomSongRef.current && lastRoomSongRef.current !== id && room.role === 'host') {
      pendingPlayRef.current = true;
    }
    lastRoomSongRef.current = id;
  }, [room.currentSongId, room.role]);

  useEffect(() => {
    if (!pendingPlayRef.current || !player.ready || player.songId !== room.currentSongId) return;
    pendingPlayRef.current = false;
    player.play();
  }, [player.ready, player.songId, player.play, room.currentSongId]);

  useEffect(() => {
    if (!player.ended) {
      handledEndRef.current = false;
      return;
    }
    if (handledEndRef.current || room.role !== 'host') return;
    handledEndRef.current = true;
    room.next();
  }, [player.ended, room.role, room.next]);

  async function copyRoom() {
    try {
      await navigator.clipboard.writeText(`${location.origin}/r/${code}`);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable
    }
  }

  if (error) {
    return (
      <div className="container page">
        <p className="form-error">{error}</p>
        <Link to="/" className="text-btn">Kembali ke beranda</Link>
      </div>
    );
  }

  if (!song) {
    return (
      <div className="container page">
        <p className="loading">Menyambung ke room {code}…</p>
      </div>
    );
  }

  return (
    <div className="container page">
      <div className="room-bar">
        <div className="room-bar-left">
          <span className="room-code">Room {code}</span>
          <span className={`chip ${room.role}`}>{room.role === 'host' ? 'Host' : 'Tamu'}</span>
          <span className="room-members">
            <UsersIcon /> {room.members}
          </span>
          <span className="room-sync">
            <DotIcon />
            {!room.connected
              ? 'menyambung…'
              : room.role === 'guest'
                ? `sinkron · ${room.offsetMs >= 0 ? '+' : ''}${room.offsetMs} ms`
                : 'menyiarkan posisi'}
          </span>
        </div>
        <div className="room-bar-right">
          {room.notice && <span className="room-notice">{room.notice}</span>}
          <button type="button" className="text-btn" onClick={copyRoom}>
            <CopyIcon /> {copied ? 'Tersalin' : 'Salin tautan room'}
          </button>
          <button type="button" className="text-btn" onClick={() => navigate('/')}>
            Keluar
          </button>
        </div>
      </div>

      <p className="room-hint">
        {room.role === 'host'
          ? 'Kamu host: putar, jeda, dan geser lagu sesukamu. Tamu mengikuti secara otomatis.'
          : 'Kamu tamu: pemutaran mengikuti host. Tombol kontrol akan dikirim sebagai permintaan ke host.'}
      </p>

      <ListenView
        song={song}
        player={player}
        onToggle={room.controlToggle}
        onSeek={room.controlSeek}
      />

      <Playlist
        queue={room.queue}
        currentUid={room.currentUid}
        role={room.role}
        onAdd={room.addToQueue}
        onMove={room.moveInQueue}
        onRemove={room.removeFromQueue}
        onJump={room.jumpTo}
        onNext={room.next}
        onPrev={room.prev}
      />
    </div>
  );
}
