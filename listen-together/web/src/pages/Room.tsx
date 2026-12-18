import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import type { Song } from '../lib/types';
import { usePlayer } from '../lib/usePlayer';
import { useRoom } from '../lib/useRoom';
import { ListenView } from '../components/ListenView';
import { CopyIcon, DotIcon, UsersIcon } from '../components/icons';

export function Room() {
  const params = useParams();
  const code = (params.code || '').toUpperCase();
  const navigate = useNavigate();
  const [song, setSong] = useState<Song | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const player = usePlayer(song);
  const room = useRoom(code, song?.id ?? null, player);

  useEffect(() => {
    if (!code) return;
    api
      .room(code)
      .then((info) => api.song(info.songId))
      .then(setSong)
      .catch((err) => setError(err instanceof Error ? err.message : 'Room tidak ditemukan'));
  }, [code]);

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
        onSong={setSong}
      />
    </div>
  );
}
