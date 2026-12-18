import { useEffect, useState, type FormEvent } from 'react';
import { api } from '../lib/api';
import type { Song, YoutubeSearchResult } from '../lib/types';
import { PlusIcon } from './icons';

interface YoutubeAddProps {
  onAdded(song: Song): void;
}

function isLink(text: string) {
  return /^https?:\/\//i.test(text) || /^(music\.|www\.)?youtu\.?be/i.test(text);
}

export function YoutubeAdd({ onAdded }: YoutubeAddProps) {
  const [text, setText] = useState('');
  const [results, setResults] = useState<YoutubeSearchResult[]>([]);
  const [doneFor, setDoneFor] = useState('');
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const query = text.trim();
  const link = isLink(query);

  useEffect(() => {
    if (!query || isLink(query)) {
      setResults([]);
      setSearching(false);
      return;
    }
    let cancelled = false;
    setError(null);
    const timer = setTimeout(() => {
      setSearching(true);
      api
        .searchYoutube(query)
        .then((found) => {
          if (cancelled) return;
          setResults(found);
          setDoneFor(query);
        })
        .catch((err) => {
          if (cancelled) return;
          setResults([]);
          setDoneFor(query);
          setError(err instanceof Error ? err.message : 'Pencarian gagal');
        })
        .finally(() => {
          if (!cancelled) setSearching(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [query]);

  async function addYoutubeId(id: string) {
    setBusy(id);
    setError(null);
    try {
      const song = await api.fromYoutubeId(id);
      setText('');
      setResults([]);
      setDoneFor('');
      onAdded(song);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Gagal menambah lagu');
    } finally {
      setBusy(null);
    }
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || !query) return;
    if (link) {
      setBusy('link');
      setError(null);
      try {
        const song = await api.fromYoutube(query);
        setText('');
        onAdded(song);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Gagal mengambil lagu');
      } finally {
        setBusy(null);
      }
    } else if (results[0] && doneFor === query) {
      await addYoutubeId(results[0].id);
    }
  }

  const pending = Boolean(query) && !link && doneFor !== query;
  const showSearching = pending || (searching && !error);
  const showResults = doneFor === query && results.length > 0;
  const showEmpty = doneFor === query && !searching && results.length === 0 && !error;

  return (
    <div className="youtube-add">
      <form className="yt-add-form" onSubmit={submit}>
        <input
          className="text-input"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="Cari lagu atau tempel tautan YouTube Music…"
          aria-label="Cari lagu YouTube Music atau tempel tautan"
        />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={busy !== null || !query || (!link && !showResults)}
        >
          {busy ? 'Menambah…' : 'Tambah'}
        </button>
      </form>

      {showSearching && <p className="yt-results-note">Mencari…</p>}

      {showResults && (
        <ul className="yt-results">
          {results.map((result) => (
            <li key={result.id} className="yt-result">
              <img className="yt-result-thumb" src={result.thumbnail} alt="" loading="lazy" />
              <span className="yt-result-meta">
                <span className="yt-result-title">{result.title}</span>
                <span className="yt-result-artist">{result.artist}</span>
              </span>
              <button
                type="button"
                className="icon-btn"
                onClick={() => addYoutubeId(result.id)}
                disabled={busy !== null}
                aria-label={`Tambah ${result.title}`}
              >
                <PlusIcon />
              </button>
            </li>
          ))}
        </ul>
      )}

      {showEmpty && <p className="yt-results-note">Tidak ada hasil.</p>}
      {error && <p className="form-error">{error}</p>}
    </div>
  );
}
