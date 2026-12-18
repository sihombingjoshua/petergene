import { useEffect, useState, type DragEvent, type FormEvent } from 'react';
import { api } from '../lib/api';
import type { QueueItem, Song } from '../lib/types';
import { BackIcon, ForwardIcon, PlusIcon } from './icons';

interface PlaylistProps {
  queue: QueueItem[];
  currentUid: string | null;
  role: 'host' | 'guest';
  onAdd(songId: string): void;
  onMove(uid: string, toIndex: number): void;
  onRemove(uid: string): void;
  onJump(uid: string): void;
  onNext(): void;
  onPrev(): void;
}

export function Playlist({
  queue,
  currentUid,
  role,
  onAdd,
  onMove,
  onRemove,
  onJump,
  onNext,
  onPrev
}: PlaylistProps) {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recent, setRecent] = useState<Song[]>([]);
  const [dragUid, setDragUid] = useState<string | null>(null);
  const [overIndex, setOverIndex] = useState<number | null>(null);

  useEffect(() => {
    api.recent().then(setRecent).catch(() => {});
  }, []);

  async function addYoutube(event: FormEvent) {
    event.preventDefault();
    if (!url.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const song = await api.fromYoutube(url.trim());
      onAdd(song.id);
      setUrl('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah lagu');
    } finally {
      setBusy(false);
    }
  }

  function startDrag(event: DragEvent<HTMLLIElement>, uid: string) {
    setDragUid(uid);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', uid);
  }

  function dragOver(event: DragEvent<HTMLLIElement>, index: number) {
    event.preventDefault();
    event.dataTransfer.dropEffect = 'move';
    setOverIndex(index);
  }

  function drop(event: DragEvent<HTMLLIElement>, index: number) {
    event.preventDefault();
    const uid = dragUid || event.dataTransfer.getData('text/plain');
    if (uid) onMove(uid, index);
    setDragUid(null);
    setOverIndex(null);
  }

  return (
    <section className="playlist">
      <div className="playlist-head">
        <div>
          <span className="eyebrow">Antrean room</span>
          <h2 className="section-title">Playlist</h2>
        </div>
        <div className="playlist-controls">
          <span className="eyebrow">{queue.length} lagu</span>
          {role === 'host' && (
            <>
              <button type="button" className="icon-btn" onClick={onPrev} aria-label="Lagu sebelumnya">
                <BackIcon />
              </button>
              <button type="button" className="icon-btn" onClick={onNext} aria-label="Lagu berikutnya">
                <ForwardIcon />
              </button>
            </>
          )}
        </div>
      </div>

      <div className="playlist-grid">
        <div className="playlist-queue">
          {queue.length === 0 ? (
            <p className="recent-empty">Antrean kosong.</p>
          ) : (
            <ol className="queue-list">
              {queue.map((item, index) => {
                const current = item.uid === currentUid;
                return (
                  <li
                    key={item.uid}
                    className={`queue-item${current ? ' current' : ''}${dragUid === item.uid ? ' dragging' : ''}${overIndex === index ? ' drop-target' : ''}`}
                    draggable
                    onDragStart={(event) => startDrag(event, item.uid)}
                    onDragOver={(event) => dragOver(event, index)}
                    onDragLeave={() => setOverIndex((value) => (value === index ? null : value))}
                    onDrop={(event) => drop(event, index)}
                    onDragEnd={() => {
                      setDragUid(null);
                      setOverIndex(null);
                    }}
                  >
                    <span className="queue-index">{String(index + 1).padStart(2, '0')}</span>
                    <span className="queue-handle" aria-hidden="true">⠿</span>
                    <span className="queue-meta">
                      <span className="queue-title">{item.title}</span>
                      <span className="queue-artist">{item.artist}</span>
                    </span>
                    <span className="queue-actions">
                      {role === 'host' && (
                        <button type="button" className="text-btn" onClick={() => onJump(item.uid)} disabled={current}>
                          Putar
                        </button>
                      )}
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => onMove(item.uid, index - 1)}
                        disabled={index === 0}
                        aria-label={`Naikkan ${item.title}`}
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        className="icon-btn"
                        onClick={() => onMove(item.uid, index + 1)}
                        disabled={index === queue.length - 1}
                        aria-label={`Turunkan ${item.title}`}
                      >
                        ↓
                      </button>
                      <button
                        type="button"
                        className="text-btn"
                        onClick={() => onRemove(item.uid)}
                        disabled={current || queue.length <= 1}
                        aria-label={`Hapus ${item.title} dari antrean`}
                      >
                        Hapus
                      </button>
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>

        <aside className="playlist-add">
          <form className="queue-add-form" onSubmit={addYoutube}>
            <span className="eyebrow">Tambah dari YouTube</span>
            <input
              className="text-input"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
              placeholder="https://music.youtube.com/watch?v=…"
              aria-label="Tautan YouTube"
            />
            <button type="submit" className="btn" disabled={busy || !url.trim()}>
              {busy ? 'Mengambil…' : 'Tambah ke antrean'}
            </button>
          </form>

          {recent.length > 0 && (
            <div className="queue-recent">
              <span className="eyebrow">Lagu terakhir</span>
              <ul>
                {recent.slice(0, 8).map((item) => (
                  <li key={item.id}>
                    <span className="queue-recent-meta">
                      <span className="queue-recent-title">{item.title}</span>
                      <span className="queue-recent-artist">{item.artist}</span>
                    </span>
                    <button
                      type="button"
                      className="icon-btn"
                      onClick={() => onAdd(item.id)}
                      aria-label={`Tambah ${item.title} ke antrean`}
                    >
                      <PlusIcon />
                    </button>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {error && <p className="form-error">{error}</p>}
        </aside>
      </div>
    </section>
  );
}
