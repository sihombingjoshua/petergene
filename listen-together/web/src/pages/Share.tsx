import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api } from '../lib/api';
import type { Song } from '../lib/types';
import { usePlayer } from '../lib/usePlayer';
import { ListenView } from '../components/ListenView';
import { ArrowIcon, LinkIcon } from '../components/icons';

export function Share() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [song, setSong] = useState<Song | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [copied, setCopied] = useState(false);
  const player = usePlayer(song);

  useEffect(() => {
    if (!id) return;
    api
      .song(id)
      .then(setSong)
      .catch((err) => setError(err instanceof Error ? err.message : 'Gagal memuat'));
  }, [id]);

  async function openRoom() {
    if (!song) return;
    setCreating(true);
    setError(null);
    try {
      const room = await api.createRoom(song.id);
      localStorage.setItem(`ln:host:${room.code}`, room.hostToken);
      navigate(`/r/${room.code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal membuka room');
      setCreating(false);
    }
  }

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      // clipboard unavailable
    }
  }

  if (error && !song) {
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
        <p className="loading">Memuat catatan…</p>
      </div>
    );
  }

  return (
    <div className="container page">
      <div className="page-bar">
        <Link to="/" className="text-btn">← Semua catatan</Link>
        <div className="page-bar-actions">
          <button type="button" className="text-btn" onClick={copyLink}>
            <LinkIcon /> {copied ? 'Tersalin' : 'Salin tautan'}
          </button>
          <button type="button" className="btn" onClick={openRoom} disabled={creating}>
            {creating ? 'Membuka…' : 'Dengarkan bersama'} <ArrowIcon />
          </button>
        </div>
      </div>

      {error && <p className="form-error">{error}</p>}

      <ListenView
        song={song}
        player={player}
        onToggle={player.toggle}
        onSeek={player.seek}
        onSong={setSong}
      />
    </div>
  );
}
