import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api } from '../lib/api';
import type { Song } from '../lib/types';
import { ArrowIcon, NoteIcon, UploadIcon } from '../components/icons';

export function Home() {
  const navigate = useNavigate();
  const [url, setUrl] = useState('');
  const [audio, setAudio] = useState<File | null>(null);
  const [lrc, setLrc] = useState<File | null>(null);
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  const [busy, setBusy] = useState<'yt' | 'upload' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<Song[]>([]);
  const [joinCode, setJoinCode] = useState('');
  const audioInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api.recent().then(setRecent).catch(() => {});
  }, []);

  async function submitYoutube(event: FormEvent) {
    event.preventDefault();
    if (!url.trim()) return;
    setBusy('yt');
    setError(null);
    try {
      const song = await api.fromYoutube(url.trim());
      navigate(`/s/${song.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengambil lagu');
      setBusy(null);
    }
  }

  async function submitUpload(event: FormEvent) {
    event.preventDefault();
    if (!audio) return;
    const form = new FormData();
    form.set('audio', audio);
    if (lrc) form.set('lrc', lrc);
    if (title.trim()) form.set('title', title.trim());
    if (artist.trim()) form.set('artist', artist.trim());
    setBusy('upload');
    setError(null);
    try {
      const song = await api.upload(form);
      navigate(`/s/${song.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal mengunggah');
      setBusy(null);
    }
  }

  function joinRoom(event: FormEvent) {
    event.preventDefault();
    const code = joinCode.trim().toUpperCase();
    if (code) navigate(`/r/${code}`);
  }

  return (
    <div className="container page">
      <section className="home-hero">
        <div className="hero-main">
          <p className="eyebrow">Berbagi lagu · lirik tersinkron</p>
          <h1 className="hero-title">
            Satu lagu,
            <br />
            <em>dua telinga,</em>
            <br />
            satu baris lirik.
          </h1>
          <p className="hero-copy">
            Bagikan lagu lewat tautan YouTube atau berkas audio Anda sendiri. Rekan Anda membuka tautannya,
            mendengarkan bersama, dan liriknya bergulir mengikuti lagu.
          </p>
        </div>

        <form className="join-card" onSubmit={joinRoom}>
          <span className="eyebrow">Sudah punya kode room?</span>
          <div className="join-row">
            <input
              className="text-input code-input"
              value={joinCode}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="ABCD23"
              maxLength={6}
              aria-label="Kode room"
            />
            <button type="submit" className="btn" disabled={!joinCode.trim()}>
              Gabung <ArrowIcon />
            </button>
          </div>
          <p className="join-note">Minta kode enam huruf dari teman yang membuka room.</p>
        </form>
      </section>

      <section className="share-forms">
        <form className="form-block" onSubmit={submitYoutube}>
          <span className="form-index">01</span>
          <h2 className="form-title">Dari YouTube</h2>
          <p className="form-copy">Tempel tautan video atau lagu dari YouTube / YouTube Music.</p>
          <div className="field-row">
            <input
              className="text-input"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://music.youtube.com/watch?v=…"
              aria-label="Tautan YouTube"
            />
            <button type="submit" className="btn btn-primary" disabled={busy !== null || !url.trim()}>
              {busy === 'yt' ? 'Mengambil…' : 'Bagikan'}
            </button>
          </div>
        </form>

        <form className="form-block" onSubmit={submitUpload}>
          <span className="form-index">02</span>
          <h2 className="form-title">Unggah berkas</h2>
          <p className="form-copy">MP3, M4A, Opus, OGG, WAV atau FLAC. Bisa sertakan LRC agar lirik langsung tersinkron.</p>

          <input
            ref={audioInput}
            type="file"
            accept="audio/*,.mp3,.m4a,.opus,.ogg,.wav,.flac"
            hidden
            onChange={(e) => setAudio(e.target.files?.[0] || null)}
          />
          <button type="button" className="file-drop" onClick={() => audioInput.current?.click()}>
            <UploadIcon />
            <span>{audio ? audio.name : 'Pilih berkas audio'}</span>
          </button>

          <div className="field-grid">
            <input className="text-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Judul (opsional)" aria-label="Judul" />
            <input className="text-input" value={artist} onChange={(e) => setArtist(e.target.value)} placeholder="Artis (opsional)" aria-label="Artis" />
          </div>

          <label className="lrc-pick">
            <span>Berkas LRC (opsional)</span>
            <input
              type="file"
              accept=".lrc,.txt"
              onChange={(e) => setLrc(e.target.files?.[0] || null)}
            />
          </label>

          <button type="submit" className="btn btn-primary" disabled={busy !== null || !audio}>
            {busy === 'upload' ? 'Mengunggah…' : 'Unggah & bagikan'}
          </button>
        </form>
      </section>

      {error && <p className="form-error">{error}</p>}

      <section className="recent">
        <div className="section-head">
          <h2 className="section-title">Catatan terakhir</h2>
          <span className="eyebrow">{recent.length} lagu</span>
        </div>
        {recent.length === 0 ? (
          <p className="recent-empty">Belum ada lagu yang dibagikan.</p>
        ) : (
          <ul className="recent-list">
            {recent.map((song, i) => (
              <li key={song.id}>
                <Link to={`/s/${song.id}`} className="recent-row">
                  <span className="recent-index">{String(i + 1).padStart(2, '0')}</span>
                  <span className="recent-icon"><NoteIcon size={18} /></span>
                  <span className="recent-title">{song.title}</span>
                  <span className="recent-artist">{song.artist}</span>
                  <span className="recent-arrow"><ArrowIcon /></span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
